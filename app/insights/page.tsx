import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import AppShell from "@/components/AppShell";
import {
  computeRecurringIssues,
  computeSlaFlags,
  computeAnomalies,
  listEscalations,
} from "@/lib/insights";
import EscalationActions from "@/components/EscalationActions";

export default async function InsightsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "customer") redirect("/chat");

  const recurring = computeRecurringIssues();
  const slaFlags = computeSlaFlags();
  const anomalies = computeAnomalies();
  const escalations = listEscalations();

  return (
    <AppShell session={session}>
      <div className="flex-1 flex flex-col min-h-0">
        <header className="border-b border-ink-200 bg-white px-6 py-3.5 shrink-0">
          <h1 className="text-[14px] font-semibold text-ink-900">Proactive detection</h1>
          <p className="text-[12px] text-ink-400 mt-0.5">
            Deterministic heuristics over live order/ticket data — computed independently of the chat
            assistant.
          </p>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-6 py-6 space-y-7">
            <Section title="Recurring issues" accent="info" empty={recurring.length === 0}>
              {recurring.map((g, i) => (
                <Row key={i}>
                  <RowTitle>{g.accountName}</RowTitle>
                  <p className="text-[13px] text-ink-700">{g.summary}</p>
                  <p className="font-mono text-[11px] text-ink-400 mt-1.5">{g.ticketIds.join(" · ")}</p>
                </Row>
              ))}
            </Section>

            <Section title="SLA / pickup-window violations" accent="warning" empty={slaFlags.length === 0}>
              {slaFlags.map((f, i) => (
                <Row key={i}>
                  <RowTitle>
                    <span className="font-mono">{f.orderId}</span> &middot; {f.accountName} &middot;{" "}
                    {f.carrier}
                  </RowTitle>
                  <p className="text-[13px] text-ink-700">{f.reason}</p>
                  <p
                    className={`text-[12px] mt-1.5 ${
                      f.creditEligible ? "text-success-700 font-medium" : "text-ink-400"
                    }`}
                  >
                    {f.creditEligible ? "Credit-eligible — " : ""}
                    {f.suggestedCreditNote}
                  </p>
                </Row>
              ))}
            </Section>

            <Section title="Unusual patterns" accent="danger" empty={anomalies.length === 0}>
              {anomalies.map((a, i) => (
                <Row key={i}>
                  <RowTitle>
                    {a.accountName}
                    {a.ticketId ? (
                      <>
                        {" "}
                        &middot; <span className="font-mono">{a.ticketId}</span>
                      </>
                    ) : null}
                  </RowTitle>
                  <p className="text-[13px] text-ink-700">{a.message}</p>
                </Row>
              ))}
            </Section>

            <Section title="Escalation queue" accent="neutral" empty={escalations.length === 0}>
              {escalations.map((e) => (
                <Row key={e.id}>
                  <div className="flex items-center justify-between gap-3">
                    <RowTitle>
                      <span className="font-mono">{e.id}</span> &middot; {e.account_id} &middot;{" "}
                      {e.category}
                    </RowTitle>
                    <StatusPill status={e.status} />
                  </div>
                  <p className="text-[13px] text-ink-700">{e.description}</p>
                  {e.proposed_resolution && (
                    <p className="text-[12px] text-ink-500 mt-1">
                      Proposed: {e.proposed_resolution}
                      {e.proposed_amount_inr != null && ` (INR ${e.proposed_amount_inr})`}
                    </p>
                  )}
                  <EscalationActions
                    escalationId={e.id}
                    status={e.status}
                    canAct={
                      e.status === "pending_manager_review"
                        ? session.role === "manager"
                        : session.role === "agent" || session.role === "manager"
                    }
                  />
                </Row>
              ))}
            </Section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

const ACCENT_BAR: Record<string, string> = {
  info: "border-l-info-500",
  warning: "border-l-warning-500",
  danger: "border-l-danger-500",
  neutral: "border-l-ink-300",
};

function Section({
  title,
  accent,
  empty,
  children,
}: {
  title: string;
  accent: "info" | "warning" | "danger" | "neutral";
  empty: boolean;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-[11px] font-semibold text-ink-400 uppercase tracking-wider mb-2">{title}</h2>
      {empty ? (
        <p className="text-[13px] text-ink-400 border border-dashed border-ink-200 rounded-md px-3.5 py-3">
          Nothing detected right now.
        </p>
      ) : (
        <div className={`border border-ink-200 rounded-md divide-y divide-ink-100 overflow-hidden border-l-[3px] ${ACCENT_BAR[accent]}`}>
          {children}
        </div>
      )}
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="bg-white px-4 py-3">{children}</div>;
}

function RowTitle({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] font-semibold text-ink-900 mb-1">{children}</p>;
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending_confirmation: "bg-warning-50 text-warning-700",
    pending_manager_review: "bg-info-50 text-info-700",
    confirmed: "bg-success-50 text-success-700",
    rejected: "bg-danger-50 text-danger-700",
  };
  return (
    <span className={`text-[10.5px] font-medium px-1.5 py-0.5 rounded shrink-0 ${map[status] ?? "bg-ink-100 text-ink-600"}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}
