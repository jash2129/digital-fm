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

Full run of all lines: in progress, results to follow.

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
