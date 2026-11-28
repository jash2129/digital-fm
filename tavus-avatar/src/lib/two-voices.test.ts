/**
 * Couples, step 2 (2026-11-29): Deepgram speaker detection. The first voice is the buyer; a second voice
 * with a real sentence is the partner, welcomed once. Tested live on 2026-11-29 with two ElevenLabs voices
 * streamed to Deepgram (nova-3, diarize=true): every word got the right speaker.
 */
import { describe, it, expect } from "vitest";
import { processClientTurn, resetCallState, getOrCreateCallState, noteVoices, BEATS, SECOND_VOICE_MIN_WORDS } from "./beat-controller";
import { speakerCounts, DEEPGRAM_LISTEN_URL } from "./deepgram-stt";
import { PARTNER_JOINED_LINE, PARTNER_PRESENT_LINE } from "./max-lines";
import { DEFAULT_DEAL_CONFIG } from "./deal-config";

let turn = 0;
const say = (sid: string, t: string, speakers?: Array<{ speaker: number; words: number }>) =>
  processClientTurn(sid, t, ++turn, DEFAULT_DEAL_CONFIG, { speakers });
const one = (t: string) => [{ speaker: 0, words: t.split(/\s+/).length }];
function atBeat(beat: number) {
  const sid = `tv_${Math.random().toString(36).slice(2)}`;
  resetCallState(sid);
  const st = getOrCreateCallState(sid, DEFAULT_DEAL_CONFIG);
  st.step0_completed = true;
  st.current_beat = beat;
  st.delivered_beats = Array.from({ length: beat }, (_, i) => i + 1);
  st.last_spoken_text = BEATS.find((b) => b.id === beat)?.text ?? "";
  return { sid, st };
}

describe("speaker detection", () => {
  it("is on in the Deepgram connection", () => {
    expect(DEEPGRAM_LISTEN_URL).toContain("diarize=true");
  });

  it("counts words per speaker", () => {
    expect(speakerCounts([{ speaker: 0 }, { speaker: 0 }, { speaker: 1 }, {}])).toEqual([
      { speaker: 0, words: 2 },
      { speaker: 1, words: 1 },
    ]);
    expect(speakerCounts(undefined)).toEqual([]);
  });

  it("the first voice is the buyer; a second needs a real sentence", () => {
    const { st } = atBeat(9);
    noteVoices(st, [{ speaker: 0, words: 8 }]);
    expect(st.voices).toMatchObject({ first: 0 });
    noteVoices(st, [{ speaker: 1, words: SECOND_VOICE_MIN_WORDS - 1 }]); // a stray word or two (flapping)
    expect(st.voices?.second).toBeUndefined();
    noteVoices(st, [{ speaker: 1, words: SECOND_VOICE_MIN_WORDS }]);
    expect(st.voices).toMatchObject({ second: 1, greetPending: true });
  });
});

describe("the partner joins the call", () => {
  it("welcomed once, before Max's normal reply, then never again", async () => {
    const { sid, st } = atBeat(9);
    await say(sid, "okay", one("okay"));
    const joined = await say(sid, "Hi there, how much does the warranty cost per month?", [{ speaker: 1, words: 10 }]);
    expect(joined.textToSpeak.startsWith(PARTNER_JOINED_LINE)).toBe(true);
    expect(joined.partnerJoined).toBe(true);
    expect(st.partner).toMatchObject({ present: true, welcomed: true });
    const later = await say(sid, "And does it cover the tires if we get a flat?", [{ speaker: 1, words: 11 }]);
    expect(later.textToSpeak).not.toContain(PARTNER_JOINED_LINE);
  });

  it("not welcomed twice when the customer already said 'she's right here'", async () => {
    const { sid } = atBeat(9);
    await say(sid, "I need to ask my wife", one("I need to ask my wife"));
    const here = await say(sid, "yes she's right here", one("yes she's right here"));
    expect(here.textToSpeak.startsWith(PARTNER_PRESENT_LINE)).toBe(true);
    const partnerSpeaks = await say(sid, "Hi, what does the tire coverage include?", [{ speaker: 1, words: 7 }]);
    expect(partnerSpeaks.textToSpeak).not.toContain(PARTNER_JOINED_LINE);
  });

  it("one voice all call: never a welcome", async () => {
    const { sid } = atBeat(6);
    for (const t of ["okay", "go on", "what does defect only mean?", "keep going"]) {
      expect((await say(sid, t, one(t))).textToSpeak).not.toContain(PARTNER_JOINED_LINE);
    }
  });

  it("no speaker data (browser recognizer): nothing changes", async () => {
    const { sid } = atBeat(9);
    expect((await say(sid, "okay")).textToSpeak).not.toContain(PARTNER_JOINED_LINE);
  });

  it("a silent turn waits: the welcome comes with the next real reply", async () => {
    const { sid } = atBeat(10);
    await say(sid, "okay", one("okay"));
    const silent = await say(sid, "Are", [{ speaker: 1, words: 1 }, { speaker: 0, words: 0 }]);
    expect(silent.textToSpeak).toBe(""); // a lone word mid-explanation is held silently
    const next = await say(sid, "you saying it covers the engine too?", [{ speaker: 1, words: 7 }]);
    expect(next.textToSpeak.startsWith(PARTNER_JOINED_LINE)).toBe(true);
  });
});
