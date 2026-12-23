/**
 * Nuance Live in the browser, Phase 2 (2026-12-23): the speaking logic, with no network or LiveKit.
 * Nuance's input is muted and the floor held from the start; Max's lines go out as instructions; the
 * call screen's speaking tracker hears "started" at the first words and "stopped" when the line is done.
 */
import { describe, it, expect } from "vitest";
import { NuanceSpeaker, PartAssembler, clockPong, type NuanceEvent } from "./nuance-client";
import { DISCLOSURE_LINE } from "./max-lines";

function setup() {
  const sent: NuanceEvent[] = [];
  const calls: string[] = [];
  const lines: Array<{ intended: string; said: string; kind: string; reason: string }> = [];
  const sp = new NuanceSpeaker(async (ev) => {
    sent.push(ev);
  }, {
    onSpeakStarted: () => calls.push("started"),
    onSpeakStopped: (r) => calls.push(`stopped:${r}`),
    onReady: () => calls.push("ready"),
    onEnded: (r) => calls.push(`ended:${r}`),
    onLineDone: (l) => lines.push(l),
  });
  return { sp, sent, calls, lines };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("session start", () => {
  it("mutes Nuance's input and holds the floor before Max may speak", async () => {
    const { sp, sent, calls } = setup();
    expect(sp.ready).toBe(false);
    sp.handle({ type: "session.started" });
    await flush();
    expect(sent.map((e) => e.type)).toEqual(["session.input_audio.mute", "session.floor.hold"]);
    expect(sent[1]).toMatchObject({ seconds: 3600, ends_on_speech: false });
    expect(sp.ready).toBe(true);
    expect(calls).toEqual(["ready"]);
  });
});

describe("speaking a line", () => {
  it("one instruction, started at the first words, stopped when done, then the floor is held again", async () => {
    const { sp, sent, calls, lines } = setup();
    await sp.speak(DISCLOSURE_LINE, 1);
    expect(sent[0]).toEqual({ type: "response.create", response: { instructions: `Say exactly these words, nothing before or after: «${DISCLOSURE_LINE}»` } });
    sp.handle({ type: "session.output_transcript.delta", delta: "Before we begin," });
    sp.handle({ type: "session.output_transcript.delta", delta: " this conversation is being recorded" });
    expect(calls).toEqual(["started"]);
    sp.handle({ type: "session.output_audio.done", reason: "completed" });
    expect(calls).toEqual(["started", "stopped:completed"]);
    expect(sent.at(-1)).toMatchObject({ type: "session.floor.hold" });
    expect(lines[0]).toMatchObject({ kind: "exact", said: "Before we begin, this conversation is being recorded", reason: "completed" });
  });

  it("a long line goes out in parts: stopped only after the last part", async () => {
    const { sp, sent, calls } = setup();
    const long = Array.from({ length: 80 }, (_, i) => `This is sentence number ${i} about the coverage.`).join(" ");
    await sp.speak(long, 9);
    const creates = () => sent.filter((e) => e.type === "response.create").length;
    expect(creates()).toBe(1);
    sp.handle({ type: "session.output_transcript.delta", delta: "This is" });
    sp.handle({ type: "session.output_audio.done", reason: "completed" });
    await flush();
    expect(creates()).toBe(2);
    expect(calls).toEqual(["started"]);
    sp.handle({ type: "session.output_audio.done", reason: "completed" });
    await flush();
    expect(calls).toEqual(["started", "stopped:completed"]);
  });

  it("barge-in: interrupt now, the rest of the line is dropped", async () => {
    const { sp, sent, calls } = setup();
    const long = Array.from({ length: 80 }, (_, i) => `Sentence ${i} about the warranty and the coverage.`).join(" ");
    await sp.speak(long, 9);
    sp.handle({ type: "session.output_transcript.delta", delta: "Sentence" });
    await sp.interrupt();
    expect(sent.at(-1)).toEqual({ type: "session.output_audio.interrupt" });
    sp.handle({ type: "session.output_audio.done", reason: "interrupted" });
    await flush();
    expect(calls).toEqual(["started", "stopped:interrupted"]);
    expect(sent.filter((e) => e.type === "response.create").length).toBe(1);
  });

  it("a refused instruction frees the speaking flag instead of waiting", async () => {
    const { sp, calls } = setup();
    await sp.speak("Got it, thank you.", 9);
    sp.handle({ type: "error", error: { code: "command_refused" } });
    expect(calls).toEqual(["stopped:error"]);
  });

  it("a silent turn sends nothing; words arriving when Max is not speaking are ignored", async () => {
    const { sp, sent, calls } = setup();
    expect(await sp.speak("", 9)).toBe(false);
    sp.handle({ type: "session.output_transcript.delta", delta: "stray" });
    expect(sent).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("Nuance ends the call: the line stops and the call screen is told", async () => {
    const { sp, calls } = setup();
    await sp.speak("Got it, thank you.", 9);
    sp.handle({ type: "session.closed", reason: "expired" });
    expect(calls).toEqual(["stopped:interrupted", "ended:expired"]);
  });
});

describe("transport helpers", () => {
  it("joins an event sent in parts, in order; out of order is dropped", () => {
    const a = new PartAssembler();
    const json = JSON.stringify({ type: "session.output_transcript.delta", delta: "hello there" });
    expect(a.add({ id: "m1", index: 0, count: 2, text: json.slice(0, 20) })).toBeNull();
    expect(a.add({ id: "m1", index: 1, count: 2, text: json.slice(20) })).toEqual({ type: "session.output_transcript.delta", delta: "hello there" });
    expect(a.add({ id: "m2", index: 1, count: 2, text: "x" })).toBeNull();
  });

  it("answers Nuance's clock ping with seq, t0, t1 and t2", () => {
    expect(clockPong({ seq: 7, t0: 100.5 }, 101, 101.002)).toEqual({ type: "clock_sync_pong", seq: 7, t0: 100.5, t1: 101, t2: 101.002 });
  });
});
