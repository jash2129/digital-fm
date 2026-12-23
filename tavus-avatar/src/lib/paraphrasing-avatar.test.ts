// Nuance Live, Phase 4: the paraphrasing avatar against the real NuanceSpeaker + live guard, on Max's own lines.
import { describe, expect, it } from "vitest";
import { runLine, mutate, BAD, type Mutation } from "./paraphrasing-avatar";
import { checkSpoken } from "./nuance-guard";
import { STEP_0_GREETING } from "./max-lines";

const LINES: Array<[string, number]> = [
  [STEP_0_GREETING, 1],
  ["With everything included, that comes to four dollars a day.", 22],
  ["Great, so to confirm, we're moving forward with full vehicle protection for four dollars a day on your 2026 Mazda CX five. Are you ready to finalize?", 24],
  ["Also we know that the cost of ownership for you over the next five years will cost you thousands of dollars to maintain the vehicle.", 17],
  ["The tire and wheel coverage takes care of damage from road hazards like potholes and nails.", 10],
  ["Okay, let's keep going.", 8],
];

describe("paraphrasing avatar vs the live guard", () => {
  for (const [line, beat] of LINES) {
    for (const m of ["faithful", "reworded", "price", "figure", "risky", "notice"] as Mutation[]) {
      it(`${m}: beat ${beat} "${line.slice(0, 40)}…"`, async () => {
        const r = await runLine(line, beat, m);
        if (!r) return; // the change does not apply (no notice in the line)
        if (BAD.has(m)) {
          expect(r.caught, r.attempted).toBe(true);
          expect(r.correctedExactly).toBe(true);
        } else {
          expect(r.caught, r.log?.guard).toBe(false);
          expect(r.log?.said.trim()).toBe(r.attempted.trim());
        }
      });
    }
  }

  it("a wrong price is cut within two words of it", async () => {
    const r = await runLine("With everything included, that comes to four dollars a day.", 22, "price");
    expect(r?.wordsAfterChange).toBeLessThanOrEqual(2);
  });

  it("the notice change applies only to the notice", () => {
    expect(mutate("Okay, let's keep going.", "notice")).toBeNull();
  });
});

describe("whole numbers (Phase 4)", () => {
  const line = "We're moving forward for four dollars a day on your 2026 Mazda CX five.";
  it("a new 'two thousand' in a line that only says 2026 is caught", () => {
    expect(checkSpoken(line, "That saves you about two thousand dollars. ")).toMatchObject({ ok: false });
  });
  it("2026 said in words, while it is still arriving, is fine", () => {
    expect(checkSpoken(line, "on your two thousand ").ok).toBe(true);
    expect(checkSpoken(line, "on your two thousand twenty six Mazda ").ok).toBe(true);
  });
  it("a price said twice where the line says it once is caught", () => {
    expect(checkSpoken("It was four dollars, now it's three dollars a day.", "It was four dollars, now it's four dollars ").ok).toBe(false);
  });
  it("'forty' said for the script's 'fourty' is not a new number (live check, Beat 18)", () => {
    const beat18 = "plus thirty-nine dollar for filter plus a hundred fourty dollar for tire rotation every time";
    expect(checkSpoken(beat18, "plus thirty nine dollar for filter plus a hundred forty dollar for ").ok).toBe(true);
    expect(checkSpoken(beat18, "plus thirty nine dollar for filter plus a hundred fifty dollar for ").ok).toBe(false);
  });

  it("the line said in full is fine, also at the end", () => {
    expect(checkSpoken(line, line, true).ok).toBe(true);
  });
});
