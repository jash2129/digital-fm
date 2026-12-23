# Nuance Live, Phase 0 spike (2026-12-23): result GO, with one design change

Two real Nuance Live calls were run from a headless test client: Node, `@livekit/rtc-node`, persona "mira" named Max in the prompt. A "customer" voice from ElevenLabs was played into the microphone. The calls lasted 109 s and 70 s, costing about $0.30. The test scripts live outside the repo (Claude's working folder) and contain no keys.

## Results

| Go/no-go point | Result |
|---|---|
| **Max says what we instruct** | **9 of 9 lines word for word.** "Say exactly" lines: identical (recording notice, $4/day, $3.50/day + "which two", the bumper-to-bumper line). "In your own words" lines also came back identical or almost: one added "So…" and "isn't". All prices and numbers were exact. |
| **Speed** | First words **0.38 to 0.61 s** after the instruction (9 lines). |
| **Interrupt** | Speech stopped **0.24 s** and **0.29 s** after `session.output_audio.interrupt` (`output_audio.done` reason `interrupted`). |
| **Stays quiet between instructions** | Yes. A floor hold (`ends_on_speech: false`) or a muted input (`session.input_audio.mute`) kept Max silent; he never spoke on his own. |
| **Nuance's own speech recognition** | **No customer transcript arrived** (`input_transcript` events), not even without a hold. Nuance did not hear the test client's audio. This was not resolved in the spike. |
| **Instructions while muted** | Work: Max speaks our instructions with Nuance's input muted (0.47 s to first words). |

## Design change for Phase 1

Instead of Nuance's transcripts, **our own Deepgram keeps listening** (as with HeyGen today), and **Nuance's input stays muted** the whole call (`session.input_audio.mute`). Nuance only speaks:

```
Customer speaks -> our Deepgram (browser) -> /api/chat/grok -> Max's controller decides
  -> response.create { instructions: "Say exactly: «…»" or "In your own words: «…»" }
  -> Max (Nuance) speaks; barge-in -> session.output_audio.interrupt (about 0.25 s)
  -> session.output_audio.done -> our "was it heard" commit
```

This means everything that already works keeps working: Deepgram, echo handling, two-voice detection for couples, turn-taking, coaching mode and the learned timing. Nuance's own turn-taking never decides anything.

## Events seen

`session.started` (session.model `nuance-live-1`, audio 24 kHz PCM, voice `mira`, delegation `client`), `session.quiet.started` / `.ended` (cause `replaced` / `session_ended`), `session.output_transcript.delta`, `session.output_audio.done` (with `start_ms` / `end_ms`), `session.input_audio.muted`, `session.usage.updated` (every 15 s), `session.closed` (with `usage.seconds`). Readiness was fast: `admitted` 0.4 to 1.9 s after the conversation was created.

## Still open

- How Max looks and sounds as "Mira" (video not checked headless).
- Whether Nuance's own recognition works with a real browser mic. Not needed with the design above.
- Real end-to-end reply time in a browser call (Deepgram end-of-turn + controller + 0.4 to 0.6 s).
- Echo: Nuance's audio plays in the browser like HeyGen's; our echo-cancelled mic and echo guard apply.
