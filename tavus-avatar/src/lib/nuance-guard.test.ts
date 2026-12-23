/**
 * Nuance Live, the live guard (Phase 3, 2026-12-23): Max's words are checked while he speaks; a new
 * number or a risky claim stops him and he says the approved line exactly; a changed recording notice
 * is said again. Every line is logged with what was meant, what was said and what the guard did.
 */
import { describe, it, expect } from "vitest";
import { checkSpoken, spellNumbers, numberToWords, wordMatch } from "./nuance-guard";
import { NuanceSpeaker, type NuanceEvent, type NuanceLineLog } from "./nuance-client";
import { DISCLOSURE_LINE } from "./max-lines";

const PRICE = "You can get everything I just mentioned for only four dollars a day.";

describe("checking Max's words", () => {
  it("the approved line, or a rewording that keeps every figure, passes", () => {
    expect(checkSpoken(PRICE, PRICE, true)).toEqual({ ok: true });
    expect(checkSpoken("Labor runs one hundred eighty to two hundred fifty dollars an hour.", "So labor runs one hundred eighty to two hundred fifty dollars an hour.", true)).toEqual({ ok: true });
  });

  it("'$4' in Nuance's transcript is the same as 'four dollars'", () => {
    expect(spellNumbers("only $4 a day")).toBe("only four dollars a day");
    expect(spellNumbers("$3.50 a day")).toBe("three dollars and fifty cents a day");
    expect(spellNumbers("$6,500 part")).toBe("six thousand five hundred dollars part");
    expect(numberToWords(8500)).toBe("eight thousand five hundred");
    expect(checkSpoken(PRICE, "You can get everything I just mentioned for only $4 a day.", true)).toEqual({ ok: true });
  });

  it("a wrong price or a new figure is caught", () => {
    expect(checkSpoken(PRICE, "You can get everything for only two dollars ", false)).toEqual({ ok: false, reason: 'new number "two"' });
    expect(checkSpoken(PRICE, "That's $2 a day", true)).toMatchObject({ ok: false });
    expect(checkSpoken("The engine can cost up to eight thousand five hundred.", "The engine can cost up to nine thousand ", false)).toMatchObject({ ok: false });
  });

  it("a risky claim the line doesn't make is caught", () => {
    expect(checkSpoken("The tire and wheel cover protects your tires.", "The tire and wheel cover protects your tires, guaranteed ", false)).toEqual({ ok: false, reason: "adds promise" });
    expect(checkSpoken("We also include GAP.", "We also include GAP, and you can get a refund ", false)).toEqual({ ok: false, reason: "adds terms" });
  });

  it("a half-arrived last word is not judged yet ('fif…' is not a number)", () => {
    expect(checkSpoken(PRICE, "You can get everything for only fif", false)).toEqual({ ok: true });
  });

  it("the recording notice must come out complete", () => {
    expect(checkSpoken(DISCLOSURE_LINE, "Before we begin, I'll go over everything with you.", true)).toEqual({ ok: false, reason: "recording notice changed" });
    expect(checkSpoken(DISCLOSURE_LINE, DISCLOSURE_LINE, true)).toEqual({ ok: true });
  });

  it("word match: 1 for word for word, lower when reworded", () => {
    expect(wordMatch(PRICE, PRICE)).toBe(1);
    expect(wordMatch(PRICE, "For four dollars a day you get it all.")).toBeLessThan(0.9);
  });
});

function speaker() {
  const sent: NuanceEvent[] = [];
  const calls: string[] = [];
  const lines: NuanceLineLog[] = [];
  const sp = new NuanceSpeaker(async (ev) => {
    sent.push(ev);
  }, {
    onSpeakStarted: () => calls.push("started"),
    onSpeakStopped: (r) => calls.push(`stopped:${r}`),
    onReady: () => {},
    onEnded: () => {},
    onLineDone: (l) => lines.push(l),
  });
  return { sp, sent, calls, lines };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const creates = (sent: NuanceEvent[]) => sent.filter((e) => e.type === "response.create") as unknown as Array<{ response: { instructions: string } }>;

describe("the guard in a call", () => {
  it("a wrong price: Max is cut off at once, says the approved line exactly, and it is logged", async () => {
    const { sp, sent, calls, lines } = speaker();
    await sp.speak(PRICE, 22);
    sp.handle({ type: "session.output_transcript.delta", delta: "You can get everything for only two dollars " });
    expect(sent.at(-1)).toEqual({ type: "session.output_audio.interrupt" });
    sp.handle({ type: "session.output_transcript.delta", delta: "a day" }); // late words from the cut line: ignored
    sp.handle({ type: "session.output_audio.done", reason: "interrupted" });
    await flush();
    const fix = creates(sent).at(-1)!.response.instructions;
    expect(fix).toBe(`Say exactly these words, nothing before or after: «Sorry, let me correct that. ${PRICE}»`);
    sp.handle({ type: "session.output_transcript.delta", delta: `Sorry, let me correct that. ${PRICE}` });
    sp.handle({ type: "session.output_audio.done", reason: "completed" });
    expect(calls).toEqual(["started", "started", "stopped:completed"]);
    expect(lines[0]).toMatchObject({ guard: 'caught (corrected): new number "two"', firstSaid: "You can get everything for only two dollars", reason: "completed" });
  });

  it("a changed recording notice is said again exactly", async () => {
    const { sp, sent, lines } = speaker();
    await sp.speak(DISCLOSURE_LINE, 1);
    sp.handle({ type: "session.output_transcript.delta", delta: "Before we begin, I'll go over everything with you. Is that okay?" });
    sp.handle({ type: "session.output_audio.done", reason: "completed" });
    await flush();
    expect(creates(sent).at(-1)!.response.instructions).toContain(`Sorry, let me correct that. ${DISCLOSURE_LINE}`);
    sp.handle({ type: "session.output_transcript.delta", delta: `Sorry, let me correct that. ${DISCLOSURE_LINE}` });
    sp.handle({ type: "session.output_audio.done", reason: "completed" });
    expect(lines[0].guard).toBe("caught (corrected): recording notice changed");
  });

  it("only one correction per line: a correction that breaks a rule is stopped", async () => {
    const { sp, sent, lines } = speaker();
    await sp.speak(PRICE, 22);
    sp.handle({ type: "session.output_transcript.delta", delta: "only two dollars " });
    sp.handle({ type: "session.output_audio.done", reason: "interrupted" });
    await flush();
    sp.handle({ type: "session.output_transcript.delta", delta: "Sorry, let me correct that. Only one dollar " });
    expect(sent.at(-1)).toEqual({ type: "session.output_audio.interrupt" });
    sp.handle({ type: "session.output_audio.done", reason: "interrupted" });
    await flush();
    expect(creates(sent).length).toBe(2);
    expect(lines[0].guard).toMatch(/^caught \(correction failed\)/);
  });

  it("the customer talking over Max cancels the correction", async () => {
    const { sp, sent, calls } = speaker();
    await sp.speak(PRICE, 22);
    sp.handle({ type: "session.output_transcript.delta", delta: "only two dollars " });
    await sp.interrupt(); // barge-in arrives before the cut is confirmed
    sp.handle({ type: "session.output_audio.done", reason: "interrupted" });
    await flush();
    expect(creates(sent).length).toBe(1);
    expect(calls.at(-1)).toBe("stopped:interrupted");
  });

  it("a reworded line with no rule broken is logged as 'said differently', never cut", async () => {
    const { sp, sent, lines } = speaker();
    await sp.speak("Wear and tear from climate, roads and driving habits causes most breakdowns, and the manufacturer does not cover it.", 10);
    sp.handle({ type: "session.output_transcript.delta", delta: "Most breakdowns come from the weather and the roads. That part is on you. " });
    sp.handle({ type: "session.output_audio.done", reason: "completed" });
    expect(sent.some((e) => e.type === "session.output_audio.interrupt")).toBe(false);
    expect(lines[0].guard).toBe("said differently");
    expect(lines[0].match).toBeLessThan(0.9);
  });
});
