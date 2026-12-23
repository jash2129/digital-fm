// Nuance Live in the browser (2026-12-23, Phase 2). Option B (docs/NUANCE-PHASE0.md): Max's controller
// decides every line, our Deepgram listens, and Nuance only speaks. Its input is muted for the whole call
// and the floor is held between lines, so it never answers on its own.
//
//   NuanceSpeaker   : pure (no network, no LiveKit), unit-tested. Turns "speak this line" into
//                     response.create instructions (several when a line is over 2,000 characters),
//                     reports started / stopped to the call screen's speaking tracker, and re-holds
//                     the floor after every line.
//   openNuanceCall  : the connection: session token from our server, POST /conversation, the events
//                     long-poll (it keeps the conversation alive), clock-sync answers, and a silent
//                     microphone track (Nuance needs one to start, but must never hear the customer).
import { nuanceInstruction } from "./nuance-instructions";
import { checkSpoken, wordMatch, SAID_DIFFERENTLY_BELOW } from "./nuance-guard";

export const NUANCE_API = "https://api.nuancelabs.ai";
export const NUANCE_TOPIC = "nuance_live";
const CLOCK_TOPIC = "clock-sync";
/** Kept between Max's lines: Nuance stays silent even if speech reaches it */
const HOLD = { type: "session.floor.hold", seconds: 3600, ends_on_speech: false, reason: "Wait for the finance manager's instruction." };

export type NuanceEvent = { type: string; [k: string]: unknown };
export type SpeakEnd = "completed" | "interrupted" | "revised" | "error";

export interface NuanceSpeakerCallbacks {
  /** the first words of a line were spoken */
  onSpeakStarted: () => void;
  /** the line is over (all its parts), or was cut */
  onSpeakStopped: (reason: SpeakEnd) => void;
  /** the session started and Nuance's input is muted: Max may speak */
  onReady: () => void;
  /** the conversation ended on Nuance's side */
  onEnded: (reason: string) => void;
  /** what Nuance actually said for a line, next to what Max meant, and what the live guard did */
  onLineDone?: (line: NuanceLineLog) => void;
  log?: (e: Record<string, unknown>) => void;
}

export interface NuanceLineLog {
  intended: string;
  /** what was said in the end (the correction, when there was one) */
  said: string;
  kind: string;
  reason: SpeakEnd;
  /** ok | said differently | caught (corrected): <why> | caught (correction failed): <why> */
  guard: string;
  /** what was said before the guard stopped it */
  firstSaid?: string;
  /** 0..1, word level: 1 = word for word */
  match: number;
}

export class NuanceSpeaker {
  private pending: string[] = [];
  private active = false;
  private started = false;
  private said = "";
  private intended = "";
  private kind = "";
  /** the live guard stopped the line and the correction is due when the cut is confirmed */
  private correctionDue = false;
  /** the correction is being spoken (only one per line) */
  private correcting = false;
  private caught = "";
  private firstSaid = "";
  ready = false;

  constructor(
    private send: (ev: NuanceEvent) => Promise<void>,
    private cb: NuanceSpeakerCallbacks,
    /** the live guard (Phase 3); on unless switched off */
    private guard = true
  ) {}

  /** Speaks one of Max's lines. Resolves once the first instruction is sent. */
  async speak(text: string, beatId: number): Promise<boolean> {
    const ins = nuanceInstruction(text, beatId);
    if (!ins) return false;
    this.pending = [...ins.instructions];
    this.intended = text.trim();
    this.kind = ins.kind;
    this.said = "";
    this.started = false;
    this.active = true;
    this.correctionDue = false;
    this.correcting = false;
    this.caught = "";
    this.firstSaid = "";
    await this.next();
    return true;
  }

  /** Barge-in: stop now, drop the rest of the line (and any correction) */
  async interrupt(): Promise<void> {
    this.pending = [];
    this.correctionDue = false;
    if (this.active) await this.send({ type: "session.output_audio.interrupt" });
  }

  /** The guard caught something: cut Max off now, then say the approved line exactly */
  private catchNow(reason: string): void {
    if (this.correcting) {
      // the correction itself broke a rule: stop, no second try
      this.caught = `caught (correction failed): ${reason}`;
      this.pending = [];
      void this.send({ type: "session.output_audio.interrupt" }).catch(() => {});
      return;
    }
    this.caught = reason;
    this.firstSaid = this.said.trim();
    this.pending = [];
    this.correctionDue = true;
    this.cb.log?.({ event: "nuance_guard_caught", reason, intended: this.intended, said: this.firstSaid });
    void this.send({ type: "session.output_audio.interrupt" }).catch(() => {});
  }

  /** The approved line again, word for word, as one or more exact instructions */
  private async correct(): Promise<void> {
    this.correctionDue = false;
    this.correcting = true;
    this.said = "";
    const fix = nuanceInstruction(`Sorry, let me correct that. ${this.intended}`, 1); // beat 1 = always exact
    this.pending = [...(fix?.instructions ?? [])];
    // the speaking tracker's watchdog runs again from the correction's start
    this.cb.onSpeakStarted();
    await this.next();
  }

  get speaking(): boolean {
    return this.active;
  }

  private async next(): Promise<void> {
    const instructions = this.pending.shift();
    if (instructions) await this.send({ type: "response.create", response: { instructions } });
  }

  private finish(reason: SpeakEnd): void {
    if (!this.active) return;
    this.active = false;
    this.pending = [];
    this.correctionDue = false;
    void this.send(HOLD).catch(() => {});
    const said = this.said.trim();
    const match = wordMatch(this.intended, said);
    const guard = this.caught
      ? this.caught.startsWith("caught (correction failed)")
        ? this.caught
        : `caught (corrected): ${this.caught}`
      : match < SAID_DIFFERENTLY_BELOW && reason === "completed"
        ? "said differently"
        : "ok";
    this.cb.onLineDone?.({ intended: this.intended, said, kind: this.kind, reason, guard, match, ...(this.firstSaid ? { firstSaid: this.firstSaid } : {}) });
    this.cb.onSpeakStopped(reason);
  }

  /** One event from Nuance's data channel */
  handle(ev: NuanceEvent): void {
    switch (ev.type) {
      case "session.started":
        void (async () => {
          await this.send({ type: "session.input_audio.mute" });
          await this.send(HOLD);
          this.ready = true;
          this.cb.onReady();
        })().catch((err) => this.cb.log?.({ event: "nuance_start_failed", reason: String(err) }));
        return;
      case "session.output_transcript.delta":
        if (!this.active) return;
        if (this.correctionDue) return; // words still arriving from the cut line
        this.said += String(ev.delta ?? "");
        if (!this.started) {
          this.started = true;
          this.cb.onSpeakStarted();
        }
        if (this.guard) {
          const v = checkSpoken(this.intended, this.correcting ? this.said.replace(/^\s*sorry,? let me correct that\.?\s*/i, "") : this.said);
          if (!v.ok) this.catchNow(v.reason);
        }
        return;
      case "session.output_audio.done": {
        const reason = (String(ev.reason ?? "completed") as SpeakEnd) || "completed";
        // The guard cut the line: now the approved line, exactly
        if (this.active && this.correctionDue) {
          void this.correct().catch(() => this.finish("error"));
          return;
        }
        // The recording notice must come out right: checked when the line is over
        if (this.guard && this.active && reason === "completed" && !this.pending.length && !this.correcting && !this.caught) {
          const v = checkSpoken(this.intended, this.said, true);
          if (!v.ok) {
            this.caught = v.reason;
            this.firstSaid = this.said.trim();
            this.cb.log?.({ event: "nuance_guard_caught", reason: v.reason, intended: this.intended, said: this.firstSaid });
            void this.correct().catch(() => this.finish("error"));
            return;
          }
        }
        // A long line goes out in parts: the next part follows the end of the last
        if (reason === "completed" && this.active && this.pending.length) {
          void this.next().catch(() => this.finish("error"));
          return;
        }
        this.finish(reason);
        return;
      }
      case "error":
        this.cb.log?.({ event: "nuance_error", error: ev.error });
        // A refused instruction that never started: free the speaking flag instead of waiting
        if (this.active && !this.started) this.finish("error");
        return;
      case "session.closed":
        this.finish("interrupted");
        this.cb.onEnded(String(ev.reason ?? "closed"));
        return;
      default:
        return;
    }
  }
}

/** Joins the parts of an event Nuance sent in pieces (message.part), in order */
export class PartAssembler {
  private parts = new Map<string, string[]>();
  add(m: { id: string; index: number; count: number; text: string }): NuanceEvent | null {
    const arr = this.parts.get(m.id) ?? [];
    if (m.index !== arr.length) {
      this.parts.delete(m.id); // out of order: dropped, as the docs say
      return null;
    }
    arr.push(m.text);
    if (m.index < m.count - 1) {
      this.parts.set(m.id, arr);
      return null;
    }
    this.parts.delete(m.id);
    try {
      return JSON.parse(arr.join("")) as NuanceEvent;
    } catch {
      return null;
    }
  }
}

/** The reply to Nuance's clock ping (it waits up to half a second) */
export function clockPong(ping: { seq: unknown; t0: unknown }, arrivedAtSec: number, nowSec: number) {
  return { type: "clock_sync_pong", seq: ping.seq, t0: ping.t0, t1: arrivedAtSec, t2: nowSec };
}

// ---------------------------------------------------------------------------------------------------
// The connection (browser only)
// ---------------------------------------------------------------------------------------------------
export interface NuanceRoomLike {
  localParticipant: {
    publishData: (data: Uint8Array, opts?: any) => Promise<void>;
    publishTrack: (track: any, opts?: any) => Promise<unknown>;
  };
}

export interface NuanceCall {
  conversationId: string;
  livekitUrl: string;
  roomToken: string;
  /** after room.connect: silent mic, then events flow through onData */
  attach: (room: NuanceRoomLike, micSource: unknown) => Promise<void>;
  /** the room's DataReceived handler for Nuance's topics */
  onData: (payload: Uint8Array, topic?: string) => void;
  send: (ev: NuanceEvent) => Promise<void>;
  speaker: NuanceSpeaker;
  /** session.close, then stop following the conversation */
  close: () => Promise<void>;
}

/**
 * The longest a Nuance call may run. Nuance sets aside credit for all of it before the call starts
 * (a 429 "credits can't pay for the 60 min" otherwise), so not an hour: a full call with Max is ~14 min.
 */
export const NUANCE_CALL_SECONDS = 20 * 60;
/** Asked for instead when the credit left can't cover NUANCE_CALL_SECONDS */
export const NUANCE_CALL_SECONDS_MIN = 15 * 60;
/** Wait before the one retry when Nuance says another call is still open (409) */
export const NUANCE_BUSY_RETRY_MS = 4000;
const OPEN_CALL_KEY = "nuance-open-call";

function rememberNuanceCall(id: string): void {
  try {
    localStorage.setItem(OPEN_CALL_KEY, id);
  } catch {
    // private mode: no memory, the 429 retry still helps
  }
}

/** Ends a conversation through our server (it holds the key); keepalive so it survives the tab closing */
function endNuanceCallOnServer(conversationId: string, pageClosing = false): void {
  try {
    if (localStorage.getItem(OPEN_CALL_KEY) === conversationId) localStorage.removeItem(OPEN_CALL_KEY);
  } catch {
    // ignore
  }
  void fetch("/api/nuance/session", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId }),
    keepalive: pageClosing,
  }).catch(() => {});
}

/** A conversation this browser opened and never ended (a reload mid-call): end it before a new one */
async function endStaleNuanceCall(): Promise<void> {
  let id: string | null = null;
  try {
    id = localStorage.getItem(OPEN_CALL_KEY);
    localStorage.removeItem(OPEN_CALL_KEY);
  } catch {
    return;
  }
  if (!id) return;
  await fetch("/api/nuance/session", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: id }) }).catch(() => {});
}

/**
 * Starts a Nuance conversation: a session token from our server, POST /conversation, then the events
 * long-poll until "admitted" (LiveKit URL and token). The poll keeps running for the whole call.
 */
export async function openNuanceCall(cb: NuanceSpeakerCallbacks, opts: { maxSessionSeconds?: number } = {}): Promise<NuanceCall> {
  // A session token works once: every try at a conversation gets a new one
  const newToken = async (): Promise<string> => {
    const tokRes = await fetch("/api/nuance/session", { method: "POST" });
    if (tokRes.status === 401) throw Object.assign(new Error("not signed in"), { status: 401 });
    const tok = (await tokRes.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!tokRes.ok || !tok.token) throw new Error(tok.error || `Nuance session failed (${tokRes.status})`);
    return tok.token;
  };
  let st = "";
  const create = async (seconds: number) => {
    st = await newToken();
    const res = await fetch(`${NUANCE_API}/conversation`, {
      method: "POST",
      headers: { Authorization: `Bearer ${st}`, "Content-Type": "application/json" },
      body: JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, max_session_seconds: seconds }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; detail?: string; code?: string; error?: { code?: string; message?: string } };
    return { res, body };
  };

  // One Nuance call at a time on this account (409 concurrency_limit): a call left open (a reload, a tab
  // closed mid-call, a start that failed half way) blocks the next one. End it first; on a 409 wait and
  // retry once with a new token.
  await endStaleNuanceCall();
  let seconds = opts.maxSessionSeconds ?? NUANCE_CALL_SECONDS;
  let { res: convRes, body: conv } = await create(seconds);
  // Nuance sets aside credit for the whole call length first: too little credit left -> ask for less
  if (convRes.status === 429 && /credit/i.test(conv.detail ?? "") && seconds > NUANCE_CALL_SECONDS_MIN) {
    cb.log?.({ event: "nuance_low_credit_retry", seconds: NUANCE_CALL_SECONDS_MIN, detail: conv.detail });
    seconds = NUANCE_CALL_SECONDS_MIN;
    ({ res: convRes, body: conv } = await create(seconds));
  } else if (convRes.status === 409) {
    cb.log?.({ event: "nuance_busy_retry", status: convRes.status, code: conv.code, detail: conv.detail });
    await new Promise((res) => setTimeout(res, NUANCE_BUSY_RETRY_MS));
    ({ res: convRes, body: conv } = await create(seconds));
  }
  if (!convRes.ok || !conv.id) {
    const why = conv.detail || conv.error?.message || conv.code || conv.error?.code || "";
    cb.log?.({ event: "nuance_conversation_refused", status: convRes.status, code: conv.code ?? conv.error?.code, detail: why });
    if (convRes.status === 409) throw new Error("Another Nuance call is still open on this account (one at a time). Wait a minute and try again.");
    if (convRes.status === 429 && /credit/i.test(why)) throw new Error(`Nuance is out of credit for a ${Math.round(seconds / 60)}-minute call: add credits on Nuance's Billing page (platform.nuancelabs.ai).`);
    throw new Error(`Nuance conversation refused (${convRes.status})${why ? `: ${why}` : ""}`);
  }
  const conversationId = conv.id;
  rememberNuanceCall(conversationId);
  // the tab closes or reloads mid-call: end the conversation so the next call is not blocked
  const onPageHide = () => endNuanceCallOnServer(conversationId, true);
  window.addEventListener("pagehide", onPageHide);

  let room: NuanceRoomLike | null = null;
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const send = async (ev: NuanceEvent) => {
    if (!room) throw new Error("Nuance room not connected");
    await room.localParticipant.publishData(enc.encode(JSON.stringify(ev)), { reliable: true, topic: NUANCE_TOPIC });
  };
  const speaker = new NuanceSpeaker(send, cb);
  const parts = new PartAssembler();

  // The events long-poll: resolves "admitted", then keeps the conversation alive
  const abort = new AbortController();
  let after = 0;
  let resolveAdmitted: (v: { livekit_url: string; token: string }) => void = () => {};
  let rejectAdmitted: (e: Error) => void = () => {};
  const admitted = new Promise<{ livekit_url: string; token: string }>((res, rej) => {
    resolveAdmitted = res;
    rejectAdmitted = rej;
  });
  void (async () => {
    while (!abort.signal.aborted) {
      try {
        const r = await fetch(`${NUANCE_API}/conversation/${conversationId}/events?after=${after}`, {
          headers: { Authorization: `Bearer ${st}` },
          signal: abort.signal,
        });
        const d = (await r.json()) as { events?: Array<{ id: number; type: string; livekit_url?: string; token?: string; reason?: string }> };
        for (const e of d.events ?? []) {
          after = Math.max(after, e.id);
          if (e.type === "admitted" && e.livekit_url && e.token) resolveAdmitted({ livekit_url: e.livekit_url, token: e.token });
          if (e.type === "ended") {
            rejectAdmitted(new Error(`Nuance conversation ended (${e.reason ?? "ended"})`));
            cb.onEnded(e.reason ?? "ended");
            abort.abort();
          }
        }
      } catch {
        if (abort.signal.aborted) return;
        await new Promise((res) => setTimeout(res, 1000));
      }
    }
  })();
  const timeout = setTimeout(() => rejectAdmitted(new Error("Nuance did not admit the call within 60 s")), 60_000);
  const adm = await admitted.finally(() => clearTimeout(timeout)).catch((err) => {
    // never admitted: end it, or it blocks the next call
    abort.abort();
    window.removeEventListener("pagehide", onPageHide);
    endNuanceCallOnServer(conversationId);
    throw err;
  });

  return {
    conversationId,
    livekitUrl: adm.livekit_url,
    roomToken: adm.token,
    speaker,
    send,
    attach: async (r, micSource) => {
      room = r;
      // A silent microphone: Nuance starts only once it hears a mic, but must never hear the customer
      // (our Deepgram listens; Nuance's input is muted too, as soon as the session starts)
      const ctx = new AudioContext();
      await ctx.resume().catch(() => {});
      const dest = ctx.createMediaStreamDestination();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain).connect(dest);
      osc.start();
      const track = dest.stream.getAudioTracks()[0];
      await r.localParticipant.publishTrack(track, { source: micSource, name: "silent-mic" });
    },
    onData: (payload, topic) => {
      let m: any;
      try {
        m = JSON.parse(dec.decode(payload));
      } catch {
        return;
      }
      if (topic === CLOCK_TOPIC && m?.type === "clock_sync_ping") {
        const arrived = Date.now() / 1000;
        if (room) void room.localParticipant.publishData(enc.encode(JSON.stringify(clockPong(m, arrived, Date.now() / 1000))), { reliable: true, topic: CLOCK_TOPIC });
        return;
      }
      if (topic !== NUANCE_TOPIC) return;
      if (m?.type === "message.part") {
        const whole = parts.add(m);
        if (whole) speaker.handle(whole);
        return;
      }
      if (m?.type) speaker.handle(m as NuanceEvent);
    },
    close: async () => {
      try {
        if (room) await send({ type: "session.close" });
      } catch {
        // the room may already be gone
      }
      setTimeout(() => abort.abort(), 3000);
      window.removeEventListener("pagehide", onPageHide);
      endNuanceCallOnServer(conversationId);
    },
  };
}
