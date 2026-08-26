"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function EscalationActions({
  escalationId,
  status,
  canAct,
}: {
  escalationId: string;
  status: string;
  canAct: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (!canAct || (status !== "pending_confirmation" && status !== "pending_manager_review")) {
    return null;
  }

  async function confirm() {
    setBusy(true);
    try {
      const res = await fetch("/api/actions/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escalationId }),
      });
      const data = await res.json();
      setNote(data.message ?? data.error ?? "Done.");
      router.refresh();
    } catch {
      setNote("Network error while confirming.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2.5">
      <button
        onClick={confirm}
        disabled={busy}
        className="text-[12px] bg-ink-900 hover:bg-ink-800 disabled:opacity-40 text-white font-medium px-3 py-1.5 rounded-md transition"
      >
        {busy ? "Confirming…" : "Confirm"}
      </button>
      {note && <p className="text-[11.5px] text-ink-400 mt-1.5">{note}</p>}
    </div>
  );
}
