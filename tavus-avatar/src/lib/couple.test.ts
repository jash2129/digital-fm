/**
 * Couples on the call (2026-11-29). Buyers often bring their partner into the decision.
 * Max asks "Is your spouse here?", handles the answer, stays neutral when they disagree, and the price
 * never drops because of the partner's view alone.
 */
import { describe, it, expect } from "vitest";
import { processControllerTurn, resetCallState, getOrCreateCallState, partnerReply, BEATS } from "./beat-controller";
import { SPOUSE_LINE, PARTNER_PRESENT_LINE, PARTNER_AWAY_LINE, PARTNER_AWAY_PRICE_LINE, PARTNER_TALK_LINE, COUPLE_NEUTRAL_LINE } from "./max-lines";
import { DEFAULT_DEAL_CONFIG } from "./deal-config";

const say = (sid: string, t: string) => processControllerTurn(sid, t, DEFAULT_DEAL_CONFIG);
function atBeat(beat: number) {
  const sid = `cp_${Math.random().toString(36).slice(2)}`;
  resetCallState(sid);
  const st = getOrCreateCallState(sid, DEFAULT_DEAL_CONFIG);
  st.step0_completed = true;
  st.current_beat = beat;
  st.delivered_beats = Array.from({ length: beat }, (_, i) => i + 1);
  st.last_spoken_text = BEATS.find((b) => b.id === beat)?.text ?? "";
  return { sid, st };
}

describe("'I need to ask my partner'", () => {
  it("every way of saying it gets 'Is your spouse here?'", async () => {
    for (const t of ["I need to ask my wife", "let me check with my husband", "I have to run it by my partner", "my girlfriend makes the decisions", "my fiance handles the finances", "I'd have to talk to my wife first"]) {
      const d = await say(atBeat(9).sid, t);
      expect(d.textToSpeak, t).toBe(SPOUSE_LINE);
      expect(d.beatId, t).toBe(9);
    }
  });

  it("'my wife and I drove it' is still an answer, not a partner objection", async () => {
    const d = await say(atBeat(2).sid, "Yes, my wife and I drove it yesterday");
    expect(d.textToSpeak).not.toBe(SPOUSE_LINE);
    expect(d.beatId).toBe(3);
  });
});

describe("the answer to 'Is your spouse here?'", () => {
  it("'Yes, she's right here': welcomed, and the call carries on (never counted as a yes to the script)", async () => {
    const { sid, st } = atBeat(2);
    await say(sid, "I need to ask my wife");
    const d = await say(sid, "Yes, she's right here next to me");
    expect(d.textToSpeak.startsWith(PARTNER_PRESENT_LINE)).toBe(true);
    expect(d.textToSpeak.length).toBeGreaterThan(PARTNER_PRESENT_LINE.length); // the test-drive question again
    expect(d.textToSpeak).toMatch(/drive/i);
    expect(d.beatId).toBe(2);
    expect(st.partner).toMatchObject({ present: true });
  });

  it("'No, she's at home': Max offers to go over everything to share, then carries on", async () => {
    const { sid, st } = atBeat(9);
    await say(sid, "I need to ask my wife");
    const d = await say(sid, "No, she's at home");
    expect(d.textToSpeak).toBe(PARTNER_AWAY_LINE);
    expect(d.beatType).toBe("continue");
    expect(st.partner).toMatchObject({ present: false });
  });

  it("at the price: time to talk it over, no pressure, no price change", async () => {
    const { sid, st } = atBeat(22);
    await say(sid, "I need to check with my husband");
    const d = await say(sid, "no he's at work");
    expect(d.textToSpeak).toBe(PARTNER_AWAY_PRICE_LINE);
    expect(st.concession_stage ?? 1).toBe(1);
  });

  it("once known, Max does not ask again", async () => {
    const { sid } = atBeat(9);
    await say(sid, "I need to ask my wife");
    await say(sid, "yes she's here");
    const again = await say(sid, "let me talk to my wife about it");
    expect(again.textToSpeak).toBe(PARTNER_TALK_LINE);
  });

  it("something else after the question is an ordinary turn", async () => {
    const { sid } = atBeat(9);
    await say(sid, "I need to ask my wife");
    const d = await say(sid, "what does the warranty cover?");
    expect(d.intent).not.toBe("partner");
  });
});

describe("the partner's view and disagreement", () => {
  it("neutral, during the explanation and at the price", async () => {
    for (const [beat, t] of [[12, "my wife says we don't need this"], [17, "my husband thinks it's too much"], [22, "my wife doesn't want it"], [22, "we don't agree on this"]] as const) {
      const { sid, st } = atBeat(beat);
      const d = await say(sid, t);
      expect(d.textToSpeak.startsWith(COUPLE_NEUTRAL_LINE), `${beat} ${t}`).toBe(true);
      expect(st.concession_stage ?? 1, `${beat} ${t}`).toBe(1); // never a price drop from the partner alone
    }
  });

  it("'she says…' counts only once a partner has come up", () => {
    const { st } = atBeat(12);
    expect(partnerReply("she says it's fine", st, "other")).toBeNull();
    st.partner = { mentioned: true };
    expect(partnerReply("she says it's too much", st, "other")?.text).toBe(COUPLE_NEUTRAL_LINE);
  });

  it("the buyer's own 'too much' at the price still runs the ladder", async () => {
    const { sid } = atBeat(22);
    await say(sid, "my wife thinks it's too much");
    const d = await say(sid, "yeah it's too much for us");
    expect(d.state.concession_stage).toBe(2);
  });
});

describe("a named price with pushback is never an acceptance (couple simulation, 2026-11-29)", () => {
  it("'four dollars a day is a bit high' drops one step, never 'so to confirm'", async () => {
    for (const t of ["We think four dollars a day is a bit high.", "four dollars a day? we don't want to pay that much", "four dollars a day is out of our budget", "I'm not sure about four dollars a day"]) {
      const { sid } = atBeat(22);
      await say(sid, "How much is it?");
      const d = await say(sid, t);
      expect(d.textToSpeak, t).not.toMatch(/so to confirm/i);
      expect(d.beatId, t).not.toBe(24);
    }
  });

  it("a plain yes to the named price goes on as the script does (Beat 23), with no price drop", async () => {
    const { sid, st } = atBeat(22);
    await say(sid, "How much is it?");
    const d = await say(sid, "Okay, four dollars a day works for us");
    expect(d.beatId).toBe(23);
    expect(st.concession_stage ?? 1).toBe(1);
    expect(d.textToSpeak).not.toMatch(/three dollars/);
  });
});
