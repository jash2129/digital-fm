// Max's line -> a Nuance Live instruction (2026-12-23, Phase 1). Max's controller picks the words; Nuance
// only speaks them. Three kinds:
//   - exact: prices, any number, the recording notice, the AI disclosure, Beat 1 and Beats 22+ (price,
//     close, verification): "Say exactly these words, nothing before or after: «…»"
//   - close: the explanation and answers: "in your own words… keep every fact, number, price and name"
//   - free: short acknowledgements with no facts ("Got it, thank you.")
// Wording tested in the Phase 0 spike (docs/NUANCE-PHASE0.md): 9 of 9 lines came back word for word.
// Pure: the call screen builds the instruction from the reply it already gets; /api/chat/grok is unchanged.

export type InstructionKind = "exact" | "close" | "free";

export interface NuanceInstruction {
  kind: InstructionKind;
  /** one or more response.create instructions, each under Nuance's 2,000-character limit */
  instructions: string[];
}

/** Nuance's limit for response.instructions */
export const NUANCE_INSTRUCTION_MAX = 2000;

const NUMBER =
  /\d|\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|dollars?|cents?|percent)\b/i;
const MUST_BE_EXACT =
  /recorded,? (?:both )?audio and video|I'm an AI|AI finance assistant|refund|cancel|insurance|guarantee|\bfree\b|mandatory|legal name|mailing address|finali[sz]e/i;

/** Which kind of instruction this line needs */
export function instructionKind(text: string, beatId: number): InstructionKind {
  if (beatId === 1 || beatId >= 22 || NUMBER.test(text) || MUST_BE_EXACT.test(text)) return "exact";
  if (text.split(/\s+/).filter(Boolean).length <= 12) return "free";
  return "close";
}

const WRAP: Record<InstructionKind, (s: string) => string> = {
  exact: (s) => `Say exactly these words, nothing before or after: «${s}»`,
  close: (s) =>
    `Say this to the customer in your own words, briefly. Keep every fact, number, price and name exactly; add nothing: «${s}»`,
  free: (s) => `Say this naturally and warmly, in your own words, without adding any facts: «${s}»`,
};

/** Splits a long line at sentence ends so each wrapped instruction fits the limit */
export function chunkLine(text: string, kind: InstructionKind, max = NUANCE_INSTRUCTION_MAX): string[] {
  const room = max - WRAP[kind]("").length;
  if (text.length <= room) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [text];
  const chunks: string[] = [];
  let cur = "";
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length > room) {
      // one very long sentence: split at word boundaries
      if (cur) { chunks.push(cur); cur = ""; }
      let part = "";
      for (const w of s.split(/\s+/)) {
        if ((part ? part.length + 1 : 0) + w.length > room) { chunks.push(part); part = w; }
        else part = part ? `${part} ${w}` : w;
      }
      if (part) cur = part;
      continue;
    }
    if ((cur ? cur.length + 1 : 0) + s.length > room) { chunks.push(cur); cur = s; }
    else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

/** The instruction(s) for one of Max's replies; null for a silent turn */
export function nuanceInstruction(text: string, beatId: number): NuanceInstruction | null {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return null;
  const kind = instructionKind(line, beatId);
  return { kind, instructions: chunkLine(line, kind).map(WRAP[kind]) };
}
