// How many people were on a call, and whether Max welcomed a partner (couples, 2026-11-29). Used by the
// Inspector, the call log sheet and the nightly report. Pure: no server-only imports.
import { PARTNER_JOINED_LINE, PARTNER_PRESENT_LINE, SPOUSE_LINE } from "./max-lines";
import type { HeygenCallLog } from "./heygen-logger";

/** A voice counts as a person once it said this many words in the call (speaker labels can flicker) */
export const PERSON_MIN_WORDS = 4;

export interface CoupleStats {
  /** distinct voices with a real sentence; null when the call has no speaker data (browser STT, simulation) */
  voices: number | null;
  /** Max welcomed a partner (a second voice, or "yes, she's right here") */
  partnerJoined: boolean;
  /** the partner came up at all ("I need to ask my wife") */
  partnerMentioned: boolean;
  /** 1, 2, … for the sheet: voices when known, else 2 when a partner joined, else 1 */
  people: number;
}

type SpeakerCounts = Array<{ speaker: number; words: number }> | undefined;

export function coupleStats(log: Pick<HeygenCallLog, "transcript" | "timingLogs" | "turnLogs">): CoupleStats {
  const words = new Map<number, number>();
  const add = (s: SpeakerCounts) => {
    for (const c of s ?? []) words.set(c.speaker, (words.get(c.speaker) ?? 0) + c.words);
  };
  for (const t of log.timingLogs ?? []) add((t as { speakers?: SpeakerCounts }).speakers);
  if (!words.size) for (const t of log.turnLogs ?? []) add((t as { speakers?: SpeakerCounts }).speakers);
  const voices = words.size ? [...words.values()].filter((n) => n >= PERSON_MIN_WORDS).length : null;

  const maxSaid = (log.transcript ?? []).filter((t) => t.role !== "user").map((t) => t.text ?? "");
  const partnerJoined =
    (log.turnLogs ?? []).some((t) => (t as { partnerJoined?: boolean }).partnerJoined) ||
    maxSaid.some((t) => t.includes(PARTNER_JOINED_LINE) || t.includes(PARTNER_PRESENT_LINE));
  const partnerMentioned = partnerJoined || maxSaid.some((t) => t.includes(SPOUSE_LINE));
  const people = voices !== null ? Math.max(voices, partnerJoined ? 2 : 1) : partnerJoined ? 2 : 1;
  return { voices, partnerJoined, partnerMentioned, people };
}
