/**
 * Moe's figures from his coaching (TXM, 22-24 Nov 2026), applied 2026-12-07 (docs/MOE-TRAINING.md):
 * engine up to $8,500, transmission $6,500, labor $180 up to $250 an hour, filter $39, maintenance four
 * years. The bumper-to-bumper term is not said, or shown, until TXM confirms 6, 7 or 10 years.
 */
import { describe, it, expect } from "vitest";
import { getFullBeatUtterance, BEAT_RECAPS, BEATS, LABOR_ANSWER } from "./beat-controller";
import { DEFAULT_DEAL_CONFIG } from "./deal-config";
import kb from "./max-knowledge-base.json";
import pricing from "../../../prompts/digital-finance-manager/pricing.json";

const said = (id: number) => getFullBeatUtterance(BEATS.find((b) => b.id === id)!, DEFAULT_DEAL_CONFIG);
const fact = (id: string) => (kb.facts as Array<{ id: string; answer: string }>).find((f) => f.id === id)!.answer;

describe("what Max says", () => {
  it("engine up to eight thousand five hundred, transmission six thousand five hundred (Beat 13)", () => {
    expect(said(13)).toMatch(/engine by itself can cost up to eight thousand five hundred transmission six thousand five hundred/i);
    expect(said(13)).not.toMatch(/seven thousand/);
    expect(BEAT_RECAPS[13]).toMatch(/eight thousand five hundred.*six thousand five hundred/);
  });

  it("labor one hundred eighty up to two hundred fifty dollars an hour (Beat 15, recap, answer)", () => {
    expect(said(15)).toContain("one hundred eighty dollars per hour up to two hundred fifty dollars per hour");
    expect(LABOR_ANSWER).toContain("one hundred eighty to two hundred fifty dollars an hour");
  });

  it("maintenance four years and filter thirty-nine dollars (Beats 18, 21)", () => {
    expect(said(18)).toMatch(/four years maintenance package/i);
    expect(said(18)).toMatch(/thirty-nine dollar/i);
    expect(said(18)).not.toMatch(/twenty-nine|\b29\b/);
    expect(said(21)).toMatch(/maintenance cover for four years/i);
    expect(BEAT_RECAPS[18]).toMatch(/four-year maintenance/);
    expect(BEAT_RECAPS[21]).toMatch(/four-year maintenance/);
  });

  it("no number of years for bumper-to-bumper anywhere Max speaks", () => {
    for (const id of [16, 20]) {
      expect(said(id), `Beat ${id}`).toMatch(/bumper to bumper/i);
      expect(said(id), `Beat ${id}`).not.toMatch(/ten years|10 years|hundred thousand mile/i);
    }
    for (const id of [16, 20]) expect(BEAT_RECAPS[id]).not.toMatch(/ten|seven|six|year|mile/i);
  });
});

describe("knowledge base and panels say the same", () => {
  it("facts", () => {
    expect(fact("repair_costs")).toMatch(/\$8,500.*\$6,500/);
    expect(fact("labor")).toContain("$180 to $250");
    expect(fact("maintenance")).toMatch(/\$39 filter/);
    expect(fact("maintenance")).not.toContain("TERM_CONFLICT");
  });

  it("panels: no bumper-to-bumper years, Moe's figures", () => {
    const vsc = (pricing as any).products.vsc;
    expect(`${vsc.label} ${vsc.title}`).not.toMatch(/\d-Year|100,000/);
    expect(vsc.bullets.join(" ")).toMatch(/\$8,500.*\$6,500/);
    expect(vsc.bullets.join(" ")).toContain("$180–$250/hr");
    expect((pricing as any).products.maintenance.bullets.join(" ")).toContain("$39");
  });
});
