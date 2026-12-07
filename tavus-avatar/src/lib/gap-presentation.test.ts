/**
 * GAP in the presentation (2026-12-07). GAP is part of the package, but Beats 1-25 never said it: only its
 * panel appeared, at Beat 20. Max now presents GAP after maintenance (start of Beat 19) with TXM's approved
 * wording, shows the GAP panel at the same moment, and includes GAP in the recap and the coverage choice.
 */
import { describe, it, expect } from "vitest";
import {
  processControllerTurn,
  resetCallState,
  getOrCreateCallState,
  getFullBeatUtterance,
  getBeatToolCalls,
  namedCoverages,
  BEAT_RECAPS,
  BEATS,
} from "./beat-controller";
import { DEFAULT_DEAL_CONFIG } from "./deal-config";

const beat = (id: number) => getFullBeatUtterance(BEATS.find((b) => b.id === id)!, DEFAULT_DEAL_CONFIG);
function atBeat(b: number) {
  const sid = `gap_${Math.random().toString(36).slice(2)}`;
  resetCallState(sid);
  const st = getOrCreateCallState(sid, DEFAULT_DEAL_CONFIG);
  st.step0_completed = true;
  st.current_beat = b;
  st.delivered_beats = Array.from({ length: b }, (_, i) => i + 1);
  st.last_spoken_text = BEATS.find((x) => x.id === b)?.text ?? "";
  return { sid, st };
}

describe("Max presents GAP", () => {
  it("Beat 19 starts with GAP (approved wording), then 'the only thing you have to worry about is gas'", () => {
    const said = beat(19);
    expect(said).toMatch(/^We also include GAP\. GAP covers the difference between what your insurance pays if the car is totaled or stolen and what you still owe on the loan/);
    expect(said).toMatch(/only thing you have to worry about is just paying for your gas/i);
  });

  it("the GAP panel shows when GAP is said (Beat 19), not a beat later", () => {
    expect(getBeatToolCalls(19)).toEqual([{ name: "show_pricing", args: { product: "gap" } }]);
    expect(getBeatToolCalls(20)).toEqual([]);
  });

  it("the recap names GAP too", () => {
    expect(beat(21)).toMatch(/GAP covers what you'd still owe on the loan/);
    expect(BEAT_RECAPS[19]).toMatch(/GAP/);
  });

  it("the walk from maintenance to the price says GAP once, before the price", async () => {
    const { sid } = atBeat(18);
    const said: string[] = [];
    let d = await processControllerTurn(sid, "okay", DEFAULT_DEAL_CONFIG);
    for (let i = 0; i < 6 && d.beatId < 22; i++) {
      said.push(d.textToSpeak);
      d = await processControllerTurn(sid, "proceed", DEFAULT_DEAL_CONFIG);
    }
    expect(d.beatId).toBe(22);
    expect(said.filter((t) => t.includes("We also include GAP")).length).toBe(1);
  });
});

describe("GAP as a coverage the customer can choose", () => {
  it("'GAP' is recognised", () => {
    expect(namedCoverages("the tires and the gap")).toEqual(["tire and wheel", "GAP coverage"]);
  });

  it("'just the warranty and GAP' at Beat 23 confirms those two, by name", async () => {
    const { sid } = atBeat(23);
    const d = await processControllerTurn(sid, "just the bumper to bumper warranty and gap", DEFAULT_DEAL_CONFIG);
    expect(d.beatId).toBe(24);
    expect(d.textToSpeak).toMatch(/bumper-to-bumper warranty/);
    expect(d.textToSpeak).toMatch(/GAP coverage/);
  });
});
