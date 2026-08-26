"use client";

import { useState } from "react";
import type { EscalationProposal } from "@/lib/agent/gemini";

type LocalStatus = EscalationProposal["status"] | "confirming" | "error";

const CATEGORY_LABEL: Record<string, string> = {
  cancellation: "Cancellation",
  service_credit: "Service credit",
  general_escalation: "Escalation",
};

export default function ConfirmationCard({ proposal }: { proposal: EscalationProposal }) {
  const [status, setStatus] = useState<LocalStatus>(proposal.status as LocalStatus);
  const [note, setNote] = useState<string | null>(null);

  async function confirm() {
    setStatus("confirming");
    try {
      const res = await fetch("/api/actions/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escalationId: proposal.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus("error");
        setNote(data.error ?? "Something went wrong.");
        return;
      }
      setStatus(data.status);
      setNote(data.message ?? null);
    } catch {
      setStatus("error");
      setNote("Network error while confirming.");
    }
  }

  const isPending = status === "pending_confirmation";

  return (
    <div className="mt-2 rounded-lg border border-ink-200 bg-white shadow-panel overflow-hidden">
      <div className="flex border-l-[3px] border-l-warning-500">
        <div className="flex-1 px-3.5 py-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-warning-700">
              Proposed &middot; {CATEGORY_LABEL[proposal.category] ?? proposal.category}
            </span>
            <span className="font-mono text-[10.5px] text-ink-400">{proposal.id}</span>
          </div>
          <p className="text-[13px] text-ink-800">{proposal.description}</p>
          {proposal.proposedResolution && (
            <p className="text-[12.5px] text-ink-600 mt-1">
              <span className="font-medium text-ink-700">Proposed resolution: </span>
              {proposal.proposedResolution}
              {proposal.proposedAmountInr != null && ` (INR ${proposal.proposedAmountInr})`}
            </p>
          )}
          {(proposal.orderId || proposal.ticketId) && (
            <p className="font-mono text-[11px] text-ink-400 mt-1">
              {proposal.orderId && `${proposal.orderId} `}
              {proposal.ticketId && proposal.ticketId}
            </p>
          )}
          {proposal.requiresManager && (
            <p className="text-[11.5px] text-danger-700 mt-1.5 font-medium">
              Exceeds INR 1,000 &mdash; requires manager approval.
            </p>
          )}

          <div className="mt-3 flex items-center gap-2">
            {isPending ? (
              <button
                onClick={confirm}
                className="bg-ink-900 hover:bg-ink-800 text-white text-[12.5px] font-medium px-3 py-1.5 rounded-md transition"
              >
                Confirm
              </button>
            ) : status === "confirming" ? (
              <span className="text-[12.5px] text-ink-500">Confirming…</span>
            ) : (
              <StatusBadge status={status} />
            )}
          </div>
          {note && <p className="text-[11.5px] text-ink-400 mt-2">{note}</p>}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: LocalStatus }) {
  const map: Record<string, { label: string; cls: string }> = {
    confirmed: { label: "Confirmed", cls: "bg-success-50 text-success-700" },
    pending_manager_review: { label: "Routed to manager review", cls: "bg-info-50 text-info-700" },
    rejected: { label: "Rejected", cls: "bg-danger-50 text-danger-700" },
    error: { label: "Error", cls: "bg-danger-50 text-danger-700" },
  };
  const info = map[status] ?? { label: status, cls: "bg-ink-100 text-ink-600" };
  return (
    <span className={`text-[11.5px] font-medium px-2 py-1 rounded ${info.cls}`}>{info.label}</span>
  );
}
