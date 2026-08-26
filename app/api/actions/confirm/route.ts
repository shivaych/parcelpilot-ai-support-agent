import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: { escalationId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const escalationId = body.escalationId;
  if (!escalationId) {
    return NextResponse.json({ error: "escalationId is required" }, { status: 400 });
  }

  const db = getDb();
  const escalation = db.prepare(`SELECT * FROM escalations WHERE id = ?`).get(escalationId) as
    | Record<string, unknown>
    | undefined;

  if (!escalation) {
    return NextResponse.json({ error: "Escalation not found" }, { status: 404 });
  }

  // Access control: customers may only confirm their own account's proposals.
  if (session.role === "customer" && escalation.account_id !== session.accountId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (escalation.status === "confirmed" || escalation.status === "rejected") {
    return NextResponse.json(
      { error: `Escalation is already '${escalation.status}' and cannot be confirmed again.` },
      { status: 409 }
    );
  }

  const requiresManager = Boolean(escalation.requires_manager);

  if (escalation.status === "pending_manager_review") {
    if (session.role !== "manager") {
      return NextResponse.json(
        { error: "This escalation requires manager approval." },
        { status: 403 }
      );
    }
    db.prepare(
      `UPDATE escalations SET status = 'confirmed', confirmed_by_persona = ?, confirmed_at = datetime('now') WHERE id = ?`
    ).run(session.personaId, escalationId);
    return NextResponse.json({ status: "confirmed", message: "Action approved by manager and recorded." });
  }

  // status === 'pending_confirmation'
  if (requiresManager && session.role !== "manager") {
    // Not rejected outright — routed to manager review, matching the SOP's manager-approval rule.
    db.prepare(`UPDATE escalations SET status = 'pending_manager_review' WHERE id = ?`).run(escalationId);
    return NextResponse.json({
      status: "pending_manager_review",
      message:
        "This action involves an amount above INR 1,000 and requires manager approval. It has been routed for manager review and has not been executed yet.",
    });
  }

  db.prepare(
    `UPDATE escalations SET status = 'confirmed', confirmed_by_persona = ?, confirmed_at = datetime('now') WHERE id = ?`
  ).run(session.personaId, escalationId);

  return NextResponse.json({
    status: "confirmed",
    message: "Action confirmed and recorded.",
  });
}
