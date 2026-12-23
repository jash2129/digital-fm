/**
 * Nuance Live, Phase 1 (2026-12-23): the provider switch, the server session token, and Max's lines as
 * Nuance instructions. HeyGen is unchanged: nothing here runs unless a call chooses Nuance.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { chooseAvatarProvider, defaultAvatarProvider } from "./avatar-provider";
import { nuanceInstruction, instructionKind, chunkLine, NUANCE_INSTRUCTION_MAX } from "./nuance-instructions";
import { createNuanceSessionToken, endNuanceConversation, nuanceEndUserId, NUANCE_SYSTEM_PROMPT } from "./nuance-api";
import { DISCLOSURE_LINE, AI_DISCLOSURE_LINE } from "./max-lines";
import { BEATS, getFullBeatUtterance } from "./beat-controller";
import { DEFAULT_DEAL_CONFIG } from "./deal-config";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("which avatar a call uses", () => {
  it("HeyGen unless told otherwise", () => {
    expect(defaultAvatarProvider(undefined)).toBe("heygen");
    expect(defaultAvatarProvider("something")).toBe("heygen");
    expect(defaultAvatarProvider("nuance")).toBe("nuance");
  });
  it("?avatar= overrides the default for one call", () => {
    expect(chooseAvatarProvider("?avatar=nuance", undefined)).toBe("nuance");
    expect(chooseAvatarProvider("?avatar=heygen", "nuance")).toBe("heygen");
    expect(chooseAvatarProvider("?stt=deepgram", "nuance")).toBe("nuance");
  });
});

describe("Max's lines as Nuance instructions", () => {
  it("prices, numbers, the recording notice and the AI disclosure are said exactly", () => {
    expect(instructionKind(DISCLOSURE_LINE, 1)).toBe("exact");
    expect(instructionKind("You can get everything I just mentioned for only four dollars a day.", 22)).toBe("exact");
    expect(instructionKind("Labor runs one hundred eighty to two hundred fifty dollars an hour.", 15)).toBe("exact");
    expect(instructionKind(AI_DISCLOSURE_LINE, 9)).toBe("exact");
    expect(instructionKind("Now that we've confirmed your paperwork, let me quickly verify your full legal name.", 25)).toBe("exact");
  });

  it("explanations in Max's own words, short acknowledgements free", () => {
    expect(instructionKind("But what you do not know is that this warranty is a defect only warranty, stated in the manual book of the vehicle in the glovebox.", 7)).toBe("close");
    expect(instructionKind("Got it, thank you.", 9)).toBe("free");
  });

  it("the wording tested in the spike", () => {
    expect(nuanceInstruction("Got it, thank you.", 9)!.instructions[0]).toMatch(/^Say this naturally and warmly/);
    expect(nuanceInstruction(DISCLOSURE_LINE, 1)!.instructions).toEqual([`Say exactly these words, nothing before or after: «${DISCLOSURE_LINE}»`]);
  });

  it("a silent turn sends nothing", () => {
    expect(nuanceInstruction("", 10)).toBeNull();
    expect(nuanceInstruction("   ", 10)).toBeNull();
  });

  it("every beat fits Nuance's 2,000-character limit, long lines split at sentence ends with nothing lost", () => {
    for (const b of BEATS) {
      const text = getFullBeatUtterance(b, DEFAULT_DEAL_CONFIG);
      const ins = nuanceInstruction(text, b.id);
      if (!ins) continue;
      for (const i of ins.instructions) expect(i.length, `Beat ${b.id}`).toBeLessThanOrEqual(NUANCE_INSTRUCTION_MAX);
    }
    const long = Array.from({ length: 80 }, (_, i) => `This is sentence number ${i} about the coverage.`).join(" ");
    const chunks = chunkLine(long, "exact");
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join(" ")).toBe(long);
  });
});

describe("the server session token", () => {
  it("sends Max's prompt and the persona, keeps the key on the server, and returns only the st_ token", async () => {
    vi.stubEnv("NUANCE_API_KEY", "nk_test_secret");
    let sent: { url: string; init: RequestInit } | null = null;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      sent = { url, init };
      return { ok: true, status: 201, json: async () => ({ token: "st_abc", expires_at: "2026-12-23T10:00:00Z", warnings: [] }) };
    }));
    const r = await createNuanceSessionToken("2f6c5a1e-visitor");
    expect(r).toEqual({ token: "st_abc", expiresAt: "2026-12-23T10:00:00Z", warnings: [] });
    expect(JSON.stringify(r)).not.toContain("nk_");
    expect(sent!.url).toBe("https://api.nuancelabs.ai/session-tokens");
    expect((sent!.init.headers as Record<string, string>).Authorization).toBe("Bearer nk_test_secret");
    const body = JSON.parse(String(sent!.init.body));
    expect(body.personality).toEqual({ system_prompt: NUANCE_SYSTEM_PROMPT, persona_id: "mira" });
    expect(body.end_user_id).toBe("2f6c5a1e-visitor");
    expect(body.interface_setup.video.input.camera).toBe(false);
  });

  it("a refusal is an error without the key in it", async () => {
    vi.stubEnv("NUANCE_API_KEY", "nk_test_secret");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ error: { code: "credits_spent" } }) })));
    await expect(createNuanceSessionToken("v")).rejects.toThrow(/credits_spent/);
    await expect(createNuanceSessionToken("v")).rejects.not.toThrow(/nk_/);
  });

  it("no key: refused before any request", async () => {
    vi.stubEnv("NUANCE_API_KEY", "");
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await expect(createNuanceSessionToken("v")).rejects.toThrow(/NUANCE_API_KEY/);
    expect(f).not.toHaveBeenCalled();
  });

  it("end_user_id is safe; ending only takes a real conversation id", async () => {
    expect(nuanceEndUserId("a b@c.com")).toBe("abc.com");
    vi.stubEnv("NUANCE_API_KEY", "nk_test_secret");
    const f = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", f);
    expect(await endNuanceConversation("not-a-uuid")).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(await endNuanceConversation("540c9200-6a5a-4564-9267-def2c2c79860")).toBe(true);
  });
});
