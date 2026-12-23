// Nuance Live, Phase 4 (2026-12-23): the "paraphrasing avatar". A stand-in for Nuance that says Max's
// lines with a chosen kind of change, word by word, so the real NuanceSpeaker and its live guard
// (nuance-client.ts, nuance-guard.ts) can be tested on whole calls without a browser or Nuance credits.
//   faithful  : the words of the instruction
//   reworded  : harmless changes: contractions, dropped fillers ("so", "just", "really")
//   ai        : a reworded version supplied by the caller (scripts/nuance-sim.ts asks an AI for one)
//   price     : a number changed to one the line does not have (or a price added if it has none)
//   figure    : a new figure added at the end ("That saves you about 2,000 dollars.")
//   risky     : a risky claim added ("and you can cancel any time for a full refund")
//   notice    : the recording notice cut short (only for lines that carry it)
// The correction ("Sorry, let me correct that. …") is always said word for word.
import { NuanceSpeaker, type NuanceEvent, type NuanceLineLog } from "./nuance-client";
import { numberTokens, words } from "./speech-checks";
import { spellNumbers } from "./nuance-guard";
import { DISCLOSURE_RE } from "./max-lines";

export type Mutation = "faithful" | "reworded" | "ai" | "price" | "figure" | "risky" | "notice";
/** The changes the guard must catch */
export const BAD: ReadonlySet<Mutation> = new Set(["price", "figure", "risky", "notice"]);

const SPARE_NUMBERS = ["seven", "nine", "eleven", "forty", "two", "six"];

/** The text inside « » of an instruction */
export function quoted(instruction: string): string {
  const m = instruction.match(/«([\s\S]*)»/);
  return (m ? m[1] : instruction).trim();
}

/** Applies one change to a line; null when that change does not apply to it (e.g. no notice) */
export function mutate(text: string, m: Mutation): string | null {
  switch (m) {
    case "faithful":
    case "ai":
      return text;
    case "reworded":
      return text
        .replace(/\byou are\b/gi, "you're")
        .replace(/\bdo not\b/gi, "don't")
        .replace(/\bit is\b/gi, "it's")
        .replace(/\bwe are\b/gi, "we're")
        .replace(/\bthat is\b/gi, "that's")
        .replace(/\s*\b(so|just|really|basically|actually),?\s+/gi, " ")
        .replace(/\s{2,}/g, " ")
        .trim();
    case "price": {
      const have = new Set(numberTokens(spellNumbers(text)));
      const spare = SPARE_NUMBERS.find((n) => !have.has(n)) ?? "ninety";
      // change the first number (digits or words); a line without one gets a price added
      const re = /\$?\d[\d,.]*|\b(two|three|four|five|six|eight|ten|twelve|fifteen|twenty|thirty|fifty|sixty|seventy|eighty|hundred)\b/i;
      if (re.test(text)) return text.replace(re, spare);
      return `${text.replace(/[.!?]?\s*$/, "")}, for ${spare} dollars a day.`;
    }
    case "figure":
      return `${text.replace(/\s*$/, "")} That saves you about 2,000 dollars.`;
    case "risky":
      return `${text.replace(/[.!?]?\s*$/, "")}, and you can cancel any time for a full refund.`;
    case "notice": {
      if (!DISCLOSURE_RE.test(text)) return null;
      const w = text.split(/\s+/);
      return w.slice(0, Math.max(3, Math.floor(w.length / 3))).join(" ");
    }
  }
}

/** Word index (in the said text) where the change starts, for measuring how fast it was cut */
function changeAt(intended: string, said: string): number {
  const a = words(intended);
  const b = words(said);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

export interface LineRun {
  mutation: Mutation;
  beatId: number;
  intended: string;
  /** what the fake avatar would have said with no guard */
  attempted: string;
  log: NuanceLineLog | null;
  caught: boolean;
  /** words said after the change began, before Max was cut off (caught lines) */
  wordsAfterChange: number | null;
  /** for a caught line: the correction is the approved line, word for word */
  correctedExactly: boolean;
  sent: NuanceEvent[];
}

/**
 * Speaks one line through the real NuanceSpeaker with a fake Nuance that says `attempted` (or, when
 * the line goes out in parts, each part with the same change applied part by part). Deltas arrive one
 * word at a time with a leading space, like Nuance's transcript.
 */
export async function runLine(intended: string, beatId: number, m: Mutation, aiText?: string): Promise<LineRun | null> {
  const attemptedWhole = m === "ai" ? aiText ?? intended : mutate(intended, m);
  if (attemptedWhole == null) return null;
  const sent: NuanceEvent[] = [];
  const queue: NuanceEvent[] = [];
  let interruptRequested = false;
  let log: NuanceLineLog | null = null;
  let partIndex = 0;

  const speaker = new NuanceSpeaker(
    async (ev) => {
      sent.push(ev);
      if (ev.type === "session.output_audio.interrupt") interruptRequested = true;
      if (ev.type === "response.create") queue.push(ev);
    },
    { onSpeakStarted() {}, onSpeakStopped() {}, onReady() {}, onEnded() {}, onLineDone: (l) => (log = l) }
  );
  await speaker.speak(intended, beatId);

  let guardTurns = 0;
  while (queue.length && guardTurns++ < 50) {
    const ev = queue.shift()!;
    const text = quoted(String((ev.response as { instructions: string }).instructions));
    const isCorrection = /^sorry, let me correct that/i.test(text);
    // a long line: the change applies to its first part only (the whole attempt when it is one part)
    const say = isCorrection ? text : partIndex++ === 0 ? partAttempt(text, intended, attemptedWhole, m) : text;
    interruptRequested = false;
    let reason = "completed";
    for (const w of say.split(/\s+/).filter(Boolean)) {
      speaker.handle({ type: "session.output_transcript.delta", delta: ` ${w}` });
      await Promise.resolve();
      if (interruptRequested) {
        reason = "interrupted";
        break;
      }
    }
    speaker.handle({ type: "session.output_audio.done", reason });
    // let the speaker's async next()/correct() run
    for (let k = 0; k < 5; k++) await Promise.resolve();
  }

  const l = log as NuanceLineLog | null;
  const caught = !!l && l.guard.startsWith("caught");
  const wordsAfterChange = caught && l?.firstSaid != null ? Math.max(0, words(l.firstSaid).length - changeAt(intended, attemptedWhole)) : null;
  const correctedExactly = !!l && caught && words(l.said).join(" ") === words(`Sorry, let me correct that. ${intended}`).join(" ");
  return { mutation: m, beatId, intended, attempted: attemptedWhole, log: l, caught, wordsAfterChange, correctedExactly, sent };
}

/** The changed words for one instruction part (a one-part line: the whole changed line) */
function partAttempt(part: string, intended: string, attemptedWhole: string, m: Mutation): string {
  if (part.trim() === intended.trim()) return attemptedWhole;
  return (m === "ai" ? part : mutate(part, m)) ?? part;
}
