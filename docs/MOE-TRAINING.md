# Moe's coaching notes from the test calls (TXM)

Moe (TXM) coached Max live during test calls, using coach mode: he says "Coach", "Coach mode" or "Coach Max", gives the note, and ends with "done" or "that's it". This file collects every coaching note found in the real (not simulated) calls in the call log sheet, what each note means, and what was done in Max. Moe's own words are quoted where the speech recognition caught them clearly; "[…]" marks words it cut off or garbled.

Source: the call log sheet (Google Sheet export, 2026-12-07). The sheet holds 28 real calls, and 6 of them have coaching (8, 22, 23 and 24 Nov). The live call logs (Inspector) could not be read for this write-up because `DEMO_API_TOKEN` in `.env.local` does not match Vercel. Customer transcripts are not copied here; only Moe's coaching is.

## Summary: what Moe taught Max

| # | Moe's note | What it means | Done in Max |
|---|---|---|---|
| 1 | "Just assume that [the customer understands you] and keep going." / "Stop asking me if I understand." / "Stop asking me if I'm with you. Continue with the presentation." / "do not ask if I understand, just continue with the presentation" | No check-ins during the explanation; keep presenting | **Done.** Phase 2: no check-ins in Beats 6–21, a 1.5 s pause, then on (`d87cbeb`) |
| 2 | "please keep going" / "proceed" / "[it happens] every time you finish the sentence" | Max stopped after every part and waited | **Done.** Phase 2: the presentation flows on by itself (`d87cbeb`) |
| 3 | "And stop repeating yourself." | Whole paragraphs were said again | **Done.** A paragraph is said in full only once; after that, a one-line recap (`d87cbeb`) |
| 4 | "Listen, Max. I'm trying to teach you." / "I did not ask you about the product. So stop trying to get ahead of yourself, here is how you present the product." / "have to be able to listen to all my feedback" | Max answered his coaching as if it were customer questions ("I don't have that detail…") | **Done.** Coaching sessions: Max says "Go ahead, I'm listening", stays silent, keeps the whole note as one, and resumes on "done" (`e49d816`) |
| 5 | "Coach Max, make sure […] this transaction is recorded" | The recording notice must always be said clearly | **Done.** Max can never ask for consent before the notice (`6bcf1c7`); new approved wording (`5625742`) |
| 6 | "That's a feedback, the cost […] is $180 per hour up to two hundred" | Labor is $180 to $200 an hour, not $130 to $160 | **Done.** TXM confirmed it 2026-11-24 (`a27a5a7`) |
| 7 | "When you say it's misdesigned, […] you say so it's a defect" | Explain "mis-designed, mis-built, mis-installed" as "a defect" | **Done.** "What does defect only mean?" is answered from Beat 7 (`a27a5a7`); "misinstalled" can also be coached as a rewording (`3c010a5`) |
| 8 | "[COACH]: explain the warranty to me" | Max could not explain the warranty when asked | **Done.** "Explain the warranty" gets both factory warranties and "defects only" (`a27a5a7`) |
| 9 | "I don't want the maintenance." | A customer dropping a coverage got a summary of that coverage | **Done.** The approved exclusion line, and at the price the "adjust the coverage" line (`cae4bb1`) |
| 10 | "[the customer picks] different products, not two" | At the price Max asks "which **two** do you see the most value in?"; Moe says the customer can pick any products | **Open.** Beat 23's "which two" is TXM's script text; see question A below |
| 11 | "It does not cover the wear and tear. […] happened because it was misdesigned or misbuilt or mis[installed]" (24 Nov) | The factory warranty covers defects only, never wear and tear | **Already in the script** (Beats 7–12) |
| 12 | "the manufacturer will step [in] to look first, because the manufacturer reserves the right […] if they find out the breakdown [was their fault] that's great […] [if not] you pay for it to fix it […] like I said 95% of the time [it's wear and tear]" (24 Nov) | How a repair claim works: diagnose first, the manufacturer decides | **Already in the script** (Beats 11–12) |
| 13 | "they will take the vehicle back from you" (24 Nov, about a defect) | Unclear: it sounds like a lemon-law or buy-back claim | **Open.** Not in the script; see question B |
| 14 | His full run-through of the pitch on 24 Nov (costs, the wrap, tire & wheel, maintenance, GAP, "only gas") | How he wants the product presented, in his own words | **Partly done.** GAP is now presented (`5e2dc5c`). His figures differ from the script; see the next table |

## Figures in Moe's 24 Nov run-through that differed from the script

Moe ran through the pitch in his own words during coaching. The speech recognition cut many of his sentences. On 2026-12-07 the clear figures were applied in Max, everywhere he says or shows them: the script as spoken, the recaps, the answers, the knowledge base and the panels. beats.json keeps TXM's original text. The rest wait for TXM.

**Applied 2026-12-07:**
- **Engine:** up to $8,500 (was $7,000).
- **Transmission:** $6,500 (was $6,000).
- **Labor:** $180 up to $250 an hour, which covers both of his statements (was $180–$200).
- **Filter:** $39 (was $29).
- **Maintenance:** four years (was five in the script; pricing.json already said four).
- **Bumper-to-bumper term:** Max no longer says or shows a number of years until TXM confirms 6, 7 or 10.

**Kept as they are:**
- **Oil change:** stays $125. Moe's "a hundred and thirty-nine" was cut mid-sentence.
- **Big-repair total:** stays as written. Only part of "eight, nine thousand" was caught.
- **GAP's "65–75%":** not used. The approved GAP answer says never to quote it.

| Item | Moe said (as transcribed) | Before 2026-12-07 (source) |
|---|---|---|
| Engine | "[engine] by itself could cost […] $8,500" | up to $7,000 (Beat 13) |
| Transmission | "Trans[mission] […] sixty five hundred" / "$6,500" | $6,000 (Beat 13) |
| AC | "could be up to four [thousand]" | almost $4,000 (same) |
| Electronics | "up to $12,000" | $100 to $12,000 (same) |
| Dashboard sensor | "a part of a huge component […] brand new part. That's a $8,500 part plus labor" | $6,500 to $8,500 (same range) |
| Labor | "any service place in the country […] up to $250 an hour" | $180 to $200 an hour (TXM-confirmed 2026-11-24) |
| Total for a big repair | "So instead of you pay eight, nine thousand" | "seventy hundred dollar for parts plus 10 hours of labor" (Beat 15) |
| Bumper-to-bumper term | "six years bumper to bumper" (said on 23 and 24 Nov) | 10 years (beats.json) vs 7 years (pricing.json): still unresolved |
| Tire & wheel | "five years tire and wheel cover […] two sets of tires over the next five years […] $350 [per tire]" | same |
| Maintenance term | "your four year[s] […] all your maintenance will be included for the next four year[s]" | 5 years (beats.json) vs 4 years (pricing.json): still unresolved |
| Oil change | "a hundred and thirty nine dollar" (?) | $125 (Beat 18) |
| Filter | "$39 for a filter" | $29 (Beat 18) |
| Tire rotation | "$140 for tire [rotation]" | $140 (same) |
| GAP | "[total loss from] fire, hail […] the auto insurance company that you have right now will pay the actual value […] usually […] to 75% of what you owe to the bank […] 25% or thirty five percent" | TXM's approved GAP answer (2026-11-25), which lists "65 to 75 percent" under **never say** |
| Closing | "[the only thing you worry about is] putting gas in the vehicle" | same (Beat 19) |

## Questions for TXM / Moe

- **A.** At the price, should Max keep "Which **two** of those do you see the most value in?" (the script), or ask which products the customer wants, any number (note 10)?
- **B.** "They will take the vehicle back from you" (note 13): what does this mean, and should Max say it?
- **C.** Bumper-to-bumper term: six, seven or ten years? Moe said six twice; the files say seven and ten.
- **D.** Maintenance term: four or five years? Moe said four; beats.json says five.
- **E.** Repair figures: engine $8,500, transmission $6,500, labor $180–$250 and filter $39 are now in Max (2026-12-07). Please confirm them, and confirm the oil change: is it $125 or $139?
- **F.** GAP: Moe described the insurer paying "65 to 75 percent" of the loan, but the approved GAP answer says never to quote that. Which is right?
- **G.** One note was cut off: "when you say the word 6,000 or 7,000, just […]" (22 Nov). What should Max do when he says those amounts?

## The calls

| Date | Call | Coaching |
|---|---|---|
| 8 Nov | `07a31a6d` (tester: Moe) | "and understand my feedback": before coach mode existed |
| 22 Nov | `9fb9ab6f` | "have to be able to listen to all my feedback before that" (note 4) |
| 22 Nov | `ac48a4bc` | Notes 1, 2, 5, 6, 9, 10 and question G |
| 23 Nov | `981386cd` | Notes 1 and 8 (including typed coaching: "[COACH]: explain the warranty to me") |
| 23 Nov | `c65e04c4` | Notes 1, 3, 4 and 7; "six year bumper to bumper" (question C) |
| 24 Nov | `9c6bdaa1` | Notes 11–14: Moe's own run-through of the pitch, in three coaching sessions (the first call with the silent coaching session working) |
