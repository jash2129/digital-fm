import { describe, it, expect } from "vitest";
import { coupleStats, PERSON_MIN_WORDS } from "./couple-stats";
import { PARTNER_JOINED_LINE, PARTNER_PRESENT_LINE, SPOUSE_LINE } from "./max-lines";

describe("coupleStats", () => {
  it("one speaker: 1 person, partnerJoined = false", () => {
    const res = coupleStats({
      transcript: [{ role: "assistant", text: "Hello", timestamp: "" }, { role: "user", text: "Hi there", timestamp: "" }],
      timingLogs: [{ turnId: 1, speakers: [{ speaker: 0, words: 10 }] } as any],
      turnLogs: [],
    });
    expect(res).toEqual({
      voices: 1,
      partnerJoined: false,
      partnerMentioned: false,
      people: 1,
    });
  });

  it("two speakers each with >= 4 words: 2 people, partnerJoined = true when welcomed", () => {
    const res = coupleStats({
      transcript: [
        { role: "assistant", text: `${PARTNER_JOINED_LINE} How can I help?`, timestamp: "" },
        { role: "user", text: "We have a question", timestamp: "" },
      ],
      timingLogs: [
        { turnId: 1, speakers: [{ speaker: 0, words: 15 }] } as any,
        { turnId: 2, speakers: [{ speaker: 1, words: 8 }] } as any,
      ],
      turnLogs: [],
    });
    expect(res.voices).toBe(2);
    expect(res.partnerJoined).toBe(true);
    expect(res.partnerMentioned).toBe(true);
    expect(res.people).toBe(2);
  });

  it("partner mentioned via SPOUSE_LINE but not present: partnerMentioned = true, partnerJoined = false", () => {
    const res = coupleStats({
      transcript: [
        { role: "assistant", text: SPOUSE_LINE, timestamp: "" },
        { role: "user", text: "No she is at home", timestamp: "" },
      ],
      timingLogs: [{ turnId: 1, speakers: [{ speaker: 0, words: 12 }] } as any],
      turnLogs: [],
    });
    expect(res.voices).toBe(1);
    expect(res.partnerJoined).toBe(false);
    expect(res.partnerMentioned).toBe(true);
    expect(res.people).toBe(1);
  });

  it("no speaker diarization (e.g. browser STT): falls back based on partner welcome", () => {
    const res = coupleStats({
      transcript: [
        { role: "assistant", text: `${PARTNER_PRESENT_LINE} What questions do you have?`, timestamp: "" },
        { role: "user", text: "We are both here", timestamp: "" },
      ],
      timingLogs: [],
      turnLogs: [],
    });
    expect(res.voices).toBeNull();
    expect(res.partnerJoined).toBe(true);
    expect(res.people).toBe(2);
  });
});
