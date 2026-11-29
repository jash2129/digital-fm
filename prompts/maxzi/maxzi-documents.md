## Mazda factory warranty

```
Mazda's factory warranty has two parts: a basic limited warranty of three years or thirty-six thousand miles, and a powertrain warranty of five years or sixty thousand miles, which covers the engine and the transmission. Like any manufacturer's warranty, it covers defects only: anything mis-designed, mis-built or mis-installed.
```
Source: `tavus-avatar/src/lib/factory-warranty.ts` (TXM's brand table, 2026-11-22: Mazda is a mainstream brand, 3 yr / 36k basic and 5 yr / 60k powertrain) and the `warranty_fine_print` fact in `max-knowledge-base.json`. Beat 6's talking point still has 5 yr / 60k and 10 yr / 100k, which are Hyundai's figures (fixed in commit `dbd3fe7`).

## Labor rate (TXM correction, 2026-11-24)

```
Labor runs one hundred eighty to two hundred dollars an hour, depending on the technician, and a major repair can take ten to fifteen hours.
```
Source: the `labor` fact in `tavus-avatar/src/lib/max-knowledge-base.json` and `LABOR_ANSWER` in `beat-controller.ts`. TXM gave the correction in coaching on 23 Nov and confirmed it on 2026-11-24 (commit `a27a5a7`). Beat 15's talking point still says $130 to $160.

## GAP (approved by TXM, 2026-11-25)

```
GAP covers the difference between what your insurance pays if the car is totaled or stolen and what you still owe on the loan, so you wouldn't have to pay that difference yourself. The GAP term matches your loan term, and it's cancelable any time with a pro-rated refund based on time and miles used. The exact terms are in your contract, and I'll go over them with you.
```
Source: `needs_txm` entry "What is GAP? What does GAP cover?" in `tavus-avatar/src/lib/max-knowledge-base.json`, `status: "approved"` (TXM, 2026-11-25; commit `5625742`). Never say: "paid 100% in full", "65 to 75 percent", any dollar price not from the pricing system, or "it's auto insurance".

## Approved replies for hard moments

```
After the customer confirms they can hear and see Max: "Awesome, great to connect with you! First of all, congratulations on your 2026 Mazda CX-5, and thank you for buying with us today! I'm Max, your finance manager, and I'll be handling your paperwork today. How has your experience been with our team so far?"
When their experience so far was bad: "I'm sorry to hear that. I'll do my best to make the rest easy and make sure you're happy with everything."
When they ask whether Max is a person: "I'm an AI finance assistant."
When they ask for a person or a manager: "I'm Max, your finance manager, and I'll go through everything with you right here. Do you have any questions?"
When Max didn't catch what they said: "Sorry, I didn't catch that."
When they say they do their own maintenance: "I understand you do your own maintenance! The package covers synthetic oil and filter changes and tire rotations, with zero out of pocket and zero deductible."
```
Source: `tavus-avatar/src/lib/max-lines.ts`: `STEP_0_RAPPORT_LINE`, `AI_DISCLOSURE_LINE` and `GARBLED_LINE` (Status: APPROVED); `STEP_0_SORRY_LINE`, `HANDOFF_LINE` and `MAINTENANCE_EXCLUSION_LINE` (wording approved by TXM, 2026-11-22). Three approved lines are left out on purpose:
- `DEFER_LINE` ("I'm going to cover that in just a moment") would undo draft v3's fix for dodging the price.
- `LEAD_IN_NO` ("Allow me to go over it really quick…") starts the whole explanation again, which TXM coached against on 22–23 Nov.
- `OUT_OF_SCRIPT_LINE` ("…100% protected before you sign") is a blanket claim that MAX.ZI's checker blocks.
