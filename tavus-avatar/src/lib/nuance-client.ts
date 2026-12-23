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
  /** what Nuance actually said for a line, next to what Max meant (for the logs and the Phase 3 guard) */
  onLineDone?: (line: { intended: string; said: string; kind: string; reason: SpeakEnd }) => void;
  log?: (e: Record<string, unknown>) => void;
}

export class NuanceSpeaker {
  private pending: string[] = [];
  private active = false;
  private started = false;
  private said = "";
  private intended = "";
  private kind = "";
  ready = false;

  constructor(
    private send: (ev: NuanceEvent) => Promise<void>,
    private cb: NuanceSpeakerCallbacks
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
    await this.next();
    return true;
  }

  /** Barge-in: stop now, drop the rest of the line */
  async interrupt(): Promise<void> {
    this.pending = [];
    if (this.active) await this.send({ type: "session.output_audio.interrupt" });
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
    void this.send(HOLD).catch(() => {});
    this.cb.onLineDone?.({ intended: this.intended, said: this.said.trim(), kind: this.kind, reason });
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
        this.said += String(ev.delta ?? "");
        if (!this.started) {
          this.started = true;
          this.cb.onSpeakStarted();
        }
        return;
      case "session.output_audio.done": {
        const reason = (String(ev.reason ?? "completed") as SpeakEnd) || "completed";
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
 * Starts a Nuance conversation: a session token from our server, POST /conversation, then the events
 * long-poll until "admitted" (LiveKit URL and token). The poll keeps running for the whole call.
 */
export async function openNuanceCall(cb: NuanceSpeakerCallbacks, opts: { maxSessionSeconds?: number } = {}): Promise<NuanceCall> {
  const tokRes = await fetch("/api/nuance/session", { method: "POST" });
  if (tokRes.status === 401) throw Object.assign(new Error("not signed in"), { status: 401 });
  const tok = (await tokRes.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!tokRes.ok || !tok.token) throw new Error(tok.error || `Nuance session failed (${tokRes.status})`);
  const st = tok.token;

  const convRes = await fetch(`${NUANCE_API}/conversation`, {
    method: "POST",
    headers: { Authorization: `Bearer ${st}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, max_session_seconds: opts.maxSessionSeconds ?? 3600 }),
  });
  const conv = (await convRes.json().catch(() => ({}))) as { id?: string; error?: { code?: string } };
  if (!convRes.ok || !conv.id) throw new Error(`Nuance conversation refused (${conv.error?.code ?? convRes.status})`);
  const conversationId = conv.id;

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
  const adm = await admitted.finally(() => clearTimeout(timeout));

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
      void fetch("/api/nuance/session", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId }) }).catch(() => {});
    },
  };
}
