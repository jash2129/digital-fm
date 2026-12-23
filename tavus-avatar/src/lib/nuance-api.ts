import "server-only";

// Nuance Live, server side (2026-12-23, Phase 1). The browser never sees the nk_ API key: this module
// creates a short-lived session token (st_) that the browser uses to start one conversation, follow its
// events and join the LiveKit room. Max's controller decides every line; Nuance only speaks it, with its
// own input muted and our Deepgram listening (docs/NUANCE-PHASE0.md).

export const NUANCE_API = "https://api.nuancelabs.ai";

/** "mira" is the only persona Nuance offers today; the prompt names it Max */
export function nuancePersonaId(): string {
  return process.env.NUANCE_PERSONA_ID?.trim() || "mira";
}

export function nuanceConfigured(): boolean {
  return Boolean(process.env.NUANCE_API_KEY?.trim());
}

/**
 * The persona's standing instructions. Kept short and strict: Max speaks only when the call screen
 * sends an instruction, and exact lines are said word for word. Tested in the Phase 0 spike: 9 of 9
 * instructed lines came back word for word.
 */
export const NUANCE_SYSTEM_PROMPT = `You are Max, the finance manager at the dealership, on a video call with a customer who has just agreed to buy their new vehicle. You are an AI finance assistant; if anyone asks, never claim to be a person.
You never decide on your own what to say. You only speak when you receive an instruction, and each reply does exactly what that instruction asks.
When an instruction says "Say exactly", say those words exactly as written, nothing before and nothing after.
When an instruction says "in your own words", keep every fact, number, price and name exactly as given, add nothing, and keep it short.
Never state a price, a number, a promise or a coverage detail unless the instruction gives it to you. Never talk about anything the instruction does not mention. Speak English only.`;

/** end_user_id must match ^[A-Za-z0-9_.:\-]{1,128}$ and must never be a name or an email */
export function nuanceEndUserId(visitorId: string): string {
  const clean = visitorId.replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 128);
  return clean || "anonymous";
}

export interface NuanceSessionToken {
  token: string;
  expiresAt: string;
  warnings: string[];
}

/** POST /session-tokens. The token must start a conversation within 60 s. */
export async function createNuanceSessionToken(visitorId: string): Promise<NuanceSessionToken> {
  const key = process.env.NUANCE_API_KEY?.trim();
  if (!key) throw new Error("NUANCE_API_KEY is not set");
  const res = await fetch(`${NUANCE_API}/session-tokens`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      personality: { system_prompt: NUANCE_SYSTEM_PROMPT, persona_id: nuancePersonaId() },
      end_user_id: nuanceEndUserId(visitorId),
      // Max does not look at the customer's camera
      interface_setup: { video: { input: { camera: false } } },
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { token?: string; expires_at?: string; warnings?: string[]; error?: { code?: string; message?: string } };
  if (!res.ok || !data.token) {
    const why = data.error?.code || data.error?.message || `status ${res.status}`;
    throw new Error(`Nuance session token refused (${why})`);
  }
  return { token: data.token, expiresAt: data.expires_at ?? "", warnings: data.warnings ?? [] };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST /conversation/{id}/end with the API key (the browser normally ends it with session.close) */
export async function endNuanceConversation(conversationId: string): Promise<boolean> {
  const key = process.env.NUANCE_API_KEY?.trim();
  if (!key || !UUID.test(conversationId)) return false;
  const res = await fetch(`${NUANCE_API}/conversation/${conversationId}/end`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Length": "0" },
  });
  return res.ok;
}
