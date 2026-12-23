import { NextResponse } from "next/server";
import { createNuanceSessionToken, endNuanceConversation, nuanceConfigured } from "@/lib/nuance-api";
import { attachVisitorCookie, getOrCreateVisitorId } from "@/lib/visitor";
import { reportError } from "@/lib/error-report";

// Nuance Live (2026-12-23). POST: a short-lived session token (st_) for the browser to start one
// conversation; the nk_ API key stays on the server. DELETE {conversationId}: end a conversation from
// the server (the browser normally sends session.close itself). Behind DEMO_API_TOKEN like every /api route.
export async function POST(request: Request) {
  if (!nuanceConfigured()) {
    return NextResponse.json({ error: "Nuance is not set up on this deployment (NUANCE_API_KEY)" }, { status: 503 });
  }
  const { visitorId, isNew } = getOrCreateVisitorId(request);
  try {
    const session = await createNuanceSessionToken(visitorId);
    const res = NextResponse.json(session, { headers: { "Cache-Control": "no-store" } });
    if (isNew) attachVisitorCookie(res, visitorId);
    return res;
  } catch (error) {
    void reportError(error, { source: "server", where: "/api/nuance/session" });
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start a Nuance session" }, { status: 502 });
  }
}

export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { conversationId?: string };
  const ok = body.conversationId ? await endNuanceConversation(body.conversationId) : false;
  return NextResponse.json({ ok });
}
