// Nuance Live, the live guard (2026-12-23, Phase 3). Nuance speaks Max's lines; in the Phase 0 spike it
// said 9 of 9 word for word, but nothing stops it rewording. This checks Max's words while he speaks
// (session.output_transcript.delta) against the line Max meant, with the same rules as AI wording
// (src/lib/speech-checks.ts):
//   - a number the line does not have (a wrong price, a figure)      -> stop now, then correct
//   - a risky claim the line does not make (refund, guarantee, free…) -> stop now, then correct
//   - the recording notice changed (checked when the line ends)      -> say it again exactly
// It cannot stop a mistake before it starts: it cuts Max off within about a word and has him say the
// approved line exactly. Pure: runs in the browser and in tests.
import { numberTokens, numberRuns, endsInNumber, addedRisk, words } from "./speech-checks";
import { DISCLOSURE_RE } from "./max-lines";

export type GuardVerdict = { ok: true } | { ok: false; reason: string };

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 0..999,999 in words ("4" -> "four", "6500" -> "six thousand five hundred") */
export function numberToWords(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n >= 1_000_000) return String(n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberToWords(n % 100)}` : ""}`;
  return `${numberToWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numberToWords(n % 1000)}` : ""}`;
}

/**
 * Nuance's transcript may write "$4" or "$3.50" where Max said "four dollars", "three dollars and
 * fifty cents": spell them out the way Max's lines do before comparing.
 */
export function spellNumbers(text: string): string {
  return text
    .replace(/\$\s?(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{2}))?/g, (_m, d: string, c?: string) => {
      const dollars = numberToWords(Number(d.replace(/,/g, "")));
      const cents = c && Number(c) > 0 ? ` and ${numberToWords(Number(c))} cents` : "";
      return `${dollars} dollars${cents}`;
    })
    .replace(/\b(\d{1,3}(?:,\d{3})+|\d+)%/g, (_m, d: string) => `${numberToWords(Number(d.replace(/,/g, "")))} percent`)
    .replace(/\b(\d{1,3}(?:,\d{3})+|\d+)\b/g, (_m, d: string) => numberToWords(Number(d.replace(/,/g, ""))));
}

/** Words already finished: the last word may still be arriving ("fif…") unless the line is over */
function settled(said: string, final: boolean): string {
  if (final || /[\s.,!?;:]$/.test(said)) return said;
  return said.replace(/\S+$/, "");
}

/** Checks what Max has said so far of `intended`; `final` once the line is over */
export function checkSpoken(intended: string, saidSoFar: string, final = false): GuardVerdict {
  const said = spellNumbers(settled(saidSoFar, final));
  if (!said.trim()) return { ok: true };
  const allowed = new Set(numberTokens(spellNumbers(intended)));
  for (const n of numberTokens(said)) if (!allowed.has(n)) return { ok: false, reason: `new number "${n}"` };
  // Whole numbers: each must be one the line says, and no more often than it says it ("two thousand"
  // is new in a line that only says "2026"; "four" twice where the line says it once is a swapped price)
  const left = new Map<string, number>();
  const intendedRuns = numberRuns(spellNumbers(intended));
  for (const r of intendedRuns) left.set(r, (left.get(r) ?? 0) + 1);
  const saidRuns = numberRuns(said);
  // the last run may still be growing ("two thousand" before "twenty six"): it only has to start a number the line says
  const open = !final && endsInNumber(said) ? saidRuns.pop() : undefined;
  for (const r of saidRuns) {
    const n = left.get(r) ?? 0;
    if (n <= 0) return { ok: false, reason: `new number "${r}"` };
    left.set(r, n - 1);
  }
  if (open && ![...left].some(([r, n]) => n > 0 && (r === open || r.startsWith(`${open} `)))) return { ok: false, reason: `new number "${open}"` };
  const risk = addedRisk(said, intended);
  if (risk) return { ok: false, reason: risk };
  if (final && DISCLOSURE_RE.test(intended) && !DISCLOSURE_RE.test(said)) return { ok: false, reason: "recording notice changed" };
  return { ok: true };
}

/** How much of the intended line was said, in order (0..1, word level): 1 = word for word */
export function wordMatch(intended: string, said: string): number {
  const a = words(spellNumbers(intended));
  const b = words(spellNumbers(said));
  if (!a.length) return b.length ? 0 : 1;
  // longest common subsequence of words
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return Math.round((prev[b.length] / Math.max(a.length, b.length)) * 100) / 100;
}

/** Below this, a line counts as "said differently" in the logs (even with no rule broken) */
export const SAID_DIFFERENTLY_BELOW = 0.9;
