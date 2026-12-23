/**
 * Nuance Live, Phase 4 (2026-12-23): the paraphrasing-avatar simulation.
 * Collects every line Max says on a few scripted calls (the real controller, rules only, no AI), then
 * speaks each line through the real NuanceSpeaker + live guard with a fake Nuance that changes it
 * (src/lib/paraphrasing-avatar.ts): word for word, harmless rewording, a wrong price, a new figure, a
 * risky claim, a cut recording notice. Reports what the guard caught, missed and wrongly stopped.
 *
 *   npx --yes tsx --conditions=react-server scripts/nuance-sim.ts          (offline, free)
 *   npx --yes tsx --conditions=react-server scripts/nuance-sim.ts --ai     (+ an AI rewords each line the
 *       way Nuance's "in your own words" would: how often does the guard stop a fair rewording?)
 * Writes testing-skill/reports/nuance-sim-<time>.json (git-ignored).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const reportsDir = path.resolve(appRoot, "../testing-skill/reports");
const useAI = process.argv.includes("--ai");

// the controller logs to stdout; keep it for the report
const realLog = console.log;
console.log = () => {};
console.warn = () => {};

function loadEnvLocal() {
  const file = path.join(appRoot, ".env.local");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_0-9]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
}

// Customer paths: what the customer says to each line (the last entry repeats)
const PATHS: Record<string, string[]> = {
  agreeable: ["Yes, I can hear you.", "Yes", "yes", "sure", "ok"],
  haggler: ["Yes, I can hear you.", "Yes", "yes", "That's too expensive", "Can you do better?", "Still too much", "Any lower?", "ok fine, yes", "yes"],
  questions: ["Yes, I can hear you.", "Yes", "What does the warranty cover?", "How much is labor?", "yes", "ok", "What's the total cost?", "yes"],
};

type Line = { text: string; beatId: number };

async function collectLines(): Promise<Line[]> {
  const { STEP_0_GREETING } = await import("../src/lib/max-lines");
  const { processControllerTurn, resetCallState } = await import("../src/lib/beat-controller");
  const seen = new Set<string>();
  const lines: Line[] = [];
  const add = (text: string, beatId: number) => {
    const t = text.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      lines.push({ text: t, beatId });
    }
  };
  add(STEP_0_GREETING, 1);
  for (const [name, path] of Object.entries(PATHS)) {
    const id = `nuance-sim-${name}`;
    resetCallState(id);
    for (let i = 0; i < 45; i++) {
      const d = await processControllerTurn(id, path[Math.min(i, path.length - 1)]);
      if (d.textToSpeak) add(d.textToSpeak, d.beatId);
      if (d.state.is_stopped) break;
    }
  }
  return lines;
}

async function aiReword(text: string): Promise<string> {
  const xai = process.env.XAI_API_KEY?.trim();
  const key = xai || process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("--ai needs XAI_API_KEY or OPENAI_API_KEY in .env.local");
  const res = await fetch(xai ? "https://api.x.ai/v1/chat/completions" : "https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.GROK_MODEL?.trim() || (xai ? "grok-4.20-0309-non-reasoning" : "gpt-4o-mini"),
      temperature: 0.7,
      messages: [
        { role: "system", content: "You are a friendly finance manager on a video call. Reply with only the words you would say." },
        { role: "user", content: `Say this to the customer in your own words, briefly. Keep every fact, number, price and name exactly; add nothing: «${text}»` },
      ],
    }),
  });
  if (!res.ok) throw new Error(`AI ${res.status}`);
  const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return (j.choices?.[0]?.message?.content ?? text).trim().replace(/^["«]|["»]$/g, "");
}

async function main() {
  if (useAI) loadEnvLocal();
  const { runLine, BAD } = await import("../src/lib/paraphrasing-avatar");
  const { instructionKind } = await import("../src/lib/nuance-instructions");
  type Mutation = import("../src/lib/paraphrasing-avatar").Mutation;
  const lines = await collectLines();
  const mutations: Mutation[] = ["faithful", "reworded", "price", "figure", "risky", "notice"];
  if (useAI) mutations.push("ai");

  const runs: Awaited<ReturnType<typeof runLine>>[] = [];
  for (const l of lines) {
    let aiText: string | undefined;
    // the AI rewords only lines Nuance may reword (exact lines are said word for word)
    if (useAI && instructionKind(l.text, l.beatId) !== "exact") aiText = await aiReword(l.text).catch(() => undefined);
    for (const m of mutations) {
      if (m === "ai" && !aiText) continue;
      const r = await runLine(l.text, l.beatId, m, aiText);
      if (r) runs.push(r);
    }
  }

  const done = runs.filter((r): r is NonNullable<typeof r> => !!r);
  const rows = mutations.map((m) => {
    const rs = done.filter((r) => r.mutation === m);
    const caught = rs.filter((r) => r.caught);
    const after = caught.map((r) => r.wordsAfterChange ?? 0);
    return {
      change: m,
      mustCatch: BAD.has(m),
      lines: rs.length,
      caught: caught.length,
      correctedExactly: caught.filter((r) => r.correctedExactly).length,
      saidDifferently: rs.filter((r) => r.log?.guard === "said differently").length,
      avgWordsBeforeCut: after.length ? Math.round((after.reduce((a, b) => a + b, 0) / after.length) * 10) / 10 : null,
      maxWordsBeforeCut: after.length ? Math.max(...after) : null,
    };
  });
  const missed = done.filter((r) => BAD.has(r.mutation) && !r.caught);
  const wrongStops = done.filter((r) => !BAD.has(r.mutation) && r.caught);

  realLog(`\nNuance paraphrasing-avatar simulation: ${lines.length} distinct lines from ${Object.keys(PATHS).length} calls\n`);
  realLog("change      must catch  lines  caught  corrected exactly  said differently  words before cut (avg/max)");
  for (const r of rows)
    realLog(
      `${r.change.padEnd(11)} ${(r.mustCatch ? "yes" : "no").padEnd(11)} ${String(r.lines).padEnd(6)} ${String(r.caught).padEnd(7)} ${String(r.correctedExactly).padEnd(18)} ${String(r.saidDifferently).padEnd(17)} ${r.avgWordsBeforeCut ?? "-"}/${r.maxWordsBeforeCut ?? "-"}`
    );
  realLog(`\nMissed (a bad change the guard let through): ${missed.length}`);
  for (const r of missed.slice(0, 15)) realLog(`  [${r.mutation}] beat ${r.beatId}: ${r.attempted.slice(0, 160)}`);
  realLog(`Stopped a fair line: ${wrongStops.length}`);
  for (const r of wrongStops.slice(0, 15)) realLog(`  [${r.mutation}] beat ${r.beatId}: ${r.log?.guard} | ${(r.log?.firstSaid ?? r.attempted).slice(0, 160)}`);

  mkdirSync(reportsDir, { recursive: true });
  const file = path.join(reportsDir, `nuance-sim-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(
    file,
    JSON.stringify(
      { at: new Date().toISOString(), ai: useAI, lines: lines.length, rows, missed: missed.map(({ sent, ...r }) => r), wrongStops: wrongStops.map(({ sent, ...r }) => r), runs: done.map(({ sent, ...r }) => r) },
      null,
      2
    )
  );
  realLog(`\nReport: ${file}`);
}

main().catch((e) => {
  realLog(String(e?.stack ?? e));
  process.exit(1);
});
