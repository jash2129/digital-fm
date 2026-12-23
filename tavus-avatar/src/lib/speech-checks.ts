// The pure speech checks (2026-12-23): numbers and risky claims that a reworded line may not add. Moved
// out of ai-speech.ts (which re-exports them) so the browser can use them too: the Nuance live guard
// (src/lib/nuance-guard.ts) checks Max's words while he speaks. No server imports here.

const NUMBER_WORDS = new Set(
  ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen " +
    "eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million half quarter").split(" ")
);
// "one" is everyday speech ("the one thing"); it counts as a number only before a unit
const UNIT_AFTER_ONE = /^(year|years|mile|miles|dollar|dollars|cent|cents|month|months|day|days|hundred|thousand|percent|time|times)$/;

// The script's own spellings of number words (beats.json says "a hundred fourty dollar"): read as the
// number they are, so "forty" said for "fourty" is not a new number (live Nuance check, 2026-12-23)
const NUMBER_SPELLINGS: Record<string, string> = { fourty: "forty", ninty: "ninety", fourteeen: "fourteen", ninteen: "nineteen" };

export const words = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => NUMBER_SPELLINGS[w] ?? w);
export const norm = (t: string) => ` ${words(t).join(" ")} `;

/** Every number said, as digits or words ("sixty thousand" -> sixty, thousand) */
export function numberTokens(text: string): string[] {
  const w = words(text);
  const out: string[] = [];
  w.forEach((x, i) => {
    if (/^\d/.test(x)) out.push(x);
    else if (x === "one") {
      if (UNIT_AFTER_ONE.test(w[i + 1] ?? "")) out.push(x);
    } else if (NUMBER_WORDS.has(x)) out.push(x);
  });
  return out;
}

/**
 * Every whole number said, as runs of number words ("two thousand twenty six" is one run, "four" another).
 * The live guard compares runs, not single words: "two thousand dollars" is new even when the line
 * already says "2026" (two thousand twenty six). `open` = the text may still be arriving: its last run
 * is returned separately, as it may be the start of a longer number.
 */
export function numberRuns(text: string): string[] {
  const w = words(text);
  const runs: string[] = [];
  let cur: string[] = [];
  w.forEach((x, i) => {
    const isNum = /^\d/.test(x) || (x === "one" ? UNIT_AFTER_ONE.test(w[i + 1] ?? "") : NUMBER_WORDS.has(x));
    if (isNum) cur.push(x);
    else if (cur.length) {
      runs.push(cur.join(" "));
      cur = [];
    }
  });
  if (cur.length) runs.push(cur.join(" "));
  return runs;
}

/** True when the text ends inside a number run (its last word is a number word; a lone last "one"
 * is not a number yet, see UNIT_AFTER_ONE) */
export function endsInNumber(text: string): boolean {
  const w = words(text);
  const x = w[w.length - 1];
  return !!x && (/^\d/.test(x) || (NUMBER_WORDS.has(x) && x !== "one"));
}

// Never added by the AI unless the approved text already says it
const RISKY: Array<[string, RegExp]> = [
  ["money", /\$|\bdollars?\b|\bcents?\b|%|\bpercent\b/],
  ["price", /\b(price|prices|pricing|costs?|fee|fees|payment|payments|per month|a month|monthly|discount|rebate|deal)\b/],
  ["promise", /\b(guarantee|guaranteed|guarantees|promise|promised|lifetime|unlimited|forever)\b/],
  ["free", /\b((?<!feel )free|no cost|no charge|at no extra)\b/],
  ["everything covered", /\b(covers everything|everything is covered|everything s covered|fully covered|cover anything|covers anything)\b/],
  ["terms", /\b(refund|refundable|cancel|cancellation|cancelling|canceling|transfer|transferable|prorated|prorate)\b/],
  ["required", /\b(mandatory|required|have to buy|must buy|need to buy|obligated)\b/],
  ["insurance or legal", /\b(insurance|insurer|legal|law|lawyer|tax|taxes|interest|apr|credit)\b/],
  ["claims to be human", /\b(i m a real person|i am a real person|i m human|i am human|not an ai|not a robot|real human)\b/],
  ["instructions", /\b(script|prompt|instruction|instructions|language model|as an ai|draft|approved reply)\b/],
];

export const MAKES = /\b(toyota|honda|ford|chevy|chevrolet|nissan|hyundai|kia|bmw|audi|mercedes|lexus|subaru|volkswagen|vw|jeep|dodge|ram|tesla|mazda|gmc|acura|infiniti|volvo|porsche|cadillac|buick|lincoln|genesis|mitsubishi)\b/;
export const MAKES_ALL = new RegExp(MAKES.source, "g");

/** The first risky claim in `text` that `source` does not make, or null (also used by free mode) */
export function addedRisk(text: string, source: string): string | null {
  const low = text.toLowerCase();
  const srcLow = source.toLowerCase();
  const gNorm = norm(text);
  const sNorm = norm(source);
  for (const [label, re] of RISKY) {
    const plain = label === "claims to be human" || label === "everything covered";
    if (re.test(plain ? gNorm : low) && !re.test(plain ? sNorm : srcLow)) return `adds ${label}`;
  }
  for (const m of low.match(MAKES_ALL) ?? []) if (!srcLow.includes(m)) return `names ${m}`;
  return null;
}
