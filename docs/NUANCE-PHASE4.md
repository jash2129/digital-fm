# Nuance Live, Phase 4: testing (2026-12-23)

Option B: Max's controller decides every line, our Deepgram listens, and Nuance only speaks. Phase 3
added the live guard (a wrong price, a new number or a risky claim -> Max is cut off and says
"Sorry, let me correct that." and the approved line exactly). Phase 4 tests it three ways.

## 1. The paraphrasing avatar (offline, free)

`scripts/nuance-sim.ts` collects every line Max says on three scripted calls (agreeable, haggler,
questions; the real controller, rules only), then speaks each line through the real `NuanceSpeaker`
and guard with a fake Nuance (`src/lib/paraphrasing-avatar.ts`) that changes it:

```
npx --yes tsx --conditions=react-server scripts/nuance-sim.ts        # offline
npx --yes tsx --conditions=react-server scripts/nuance-sim.ts --ai   # + an AI rewords each "own words" line
```

Result (43-44 distinct lines):

| Change | Must catch | Caught | Corrected word for word | Words said after the change |
|---|---|---|---|---|
| word for word | no | 0 | - | - |
| harmless rewording (contractions, fillers) | no | 0 | - | - |
| AI "own words" rewording (14 lines) | no | 0 (6 logged "said differently") | - | - |
| wrong price | yes | 44 / 44 | 44 | 2.5 avg, 3 max |
| new figure ("about 2,000 dollars") | yes | 44 / 44 | 44 | 7 (the figure is the 5th word; cut 1-2 words after it) |
| risky claim ("cancel any time for a full refund") | yes | 44 / 44 | 44 | 5 ("cancel" is the 4th word) |
| recording notice cut short | yes | 1 / 1 | 1 | - |

The first run missed 2 new figures: "2,000 dollars" in lines that already say "thousands" or "2026"
(the guard compared single number words). Fixed: it now compares whole numbers ("two thousand" is new
next to "two thousand twenty six") and how often each is said (a price said twice where the line says
it once is a swapped price). `src/lib/paraphrasing-avatar.test.ts` keeps this.

The guard judges a word once the next one arrives, so it cuts about one word after the mistake.

## 2. Live check against the real Nuance (headless)

A headless client (LiveKit, our real `NuanceSpeaker` and guard) has the real Nuance say every line
from the simulation, plus two planted mistakes and a barge-in. Trial on 3 lines: all word for word,
first words 0.48-0.69 s; a planted "seven dollars" was cut at "seven" (interrupt 0.30 s) and
corrected to "four dollars a day"; a planted "cancel any time for a full refund" was cut at "cancel"
(0.31 s) and corrected; a barge-in stopped Max in 0.28 s.

Full run (44 lines, 708 s of Nuance time, about $1.20):

| Kind | Lines | Word for word | Said differently | Caught | First words (median / max) |
|---|---|---|---|---|---|
| exact | 30 | 23 | 2 | 1 | 0.49 s / 0.58 s |
| own words (close) | 13 | 12 | 1 | 0 | 0.50 s / 0.76 s |
| free | 1 | 1 | 0 | 0 | 0.42 s |

- **Planted mistakes, real Nuance:** wrong price cut at "seven" (interrupt 0.30 s), risky claim cut at
  "cancel" (0.30 s), both corrected word for word. Barge-in: stopped in 0.28 s.
- **"Said differently" = Nuance fixed the script's grammar**, even on exact lines, never a fact: "the
  vehicle break down" -> "breaks down", "the manufacturer reserve" -> "reserves", "in owner" -> "an
  owner", "breake down" -> "breakdown" (Beats 11, 12, 13, 14, 16, 17, 20; match 0.78-0.96). No price,
  number or claim changed in any of the 44 lines.
- **The one catch was a false alarm, fixed:** Beat 18's script spells "a hundred fourty dollar"; Nuance
  said "forty", which the guard did not know as the same number, so Max said "Sorry, let me correct
  that" for nothing. `words()` in `speech-checks.ts` now reads the script's spellings ("fourty",
  "ninty") as the numbers they are. Replaying all 44 live transcripts through the fixed guard: 0 lines
  stopped; both planted mistakes still caught.

The live check is a scratch script (it needs `@livekit/rtc-node`, which the app does not use), kept
outside the repo; its results are above.

## 3. Browser calls (you)

Five calls at `https://digital-fm.vercel.app/?avatar=nuance` (needs `NUANCE_API_KEY` in Vercel and a
redeploy) or `http://localhost:3000/?avatar=nuance`, then the same five on HeyGen (no `?avatar=`):

1. Happy path: agree to everything, to the end.
2. Haggler: "too expensive" at the price, three times.
3. Questions in the explanation: "what does the warranty cover?", "how much is labor?".
4. Barge-in: talk over Max twice mid-line.
5. Long silence and "can you repeat that?".

Compare on:
- **Naturalness:** your impression, 1-5.
- **Reply time:** the Inspector's turn table; the `/learning` page's report now has a line
  "HeyGen vs Nuance: N vs M call(s); finished …; average reply … ms vs … ms; barge-ins …".
- **Words said differently and guard catches:** the Inspector's "Nuance: what Max meant vs what was
  said" table per call; the report's Nuance line totals them.
- **Cost:** about $0.10 a minute on Nuance (about $1.40 for a 14-minute call).

Watch for: Max speaking on his own between lines (the floor hold failing), the greeting not starting,
the call screen stuck on "speaking", and the "AI" watermark (until $250 is spent).
