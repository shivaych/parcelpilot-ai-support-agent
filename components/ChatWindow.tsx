"use client";

import { useState, useRef, useEffect } from "react";
import type { SessionData } from "@/lib/auth/session";
import type { EscalationProposal } from "@/lib/agent/gemini";
import ConfirmationCard from "./ConfirmationCard";

interface ToolTraceEntry {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  toolTrace?: ToolTraceEntry[];
  proposals?: EscalationProposal[];
  error?: boolean;
}

const TOOL_LABEL: Record<string, string> = {
  search_policy_documents: "search_policy_documents",
  query_account_data: "query_account_data",
  propose_escalation: "propose_escalation",
};

const SUGGESTIONS_BY_ROLE: Record<string, string[]> = {
  customer: [
    "What's your standard cancellation fee policy?",
    "Can you check the status of my recent orders?",
    "I think my parcel was picked up but the app still says BOOKED — what's going on?",
  ],
  agent: [
    "Look up ticket TKT-504 and tell me what's going on with that order.",
    "Is LumenWorks entitled to a service credit on ORD-2002?",
    "Compare Northstar's contracted SLAs to the default policy.",
  ],
  manager: [
    "Show me all pending escalations awaiting manager approval.",
    "What's the failed-pickup credit policy for LumenWorks vs. the default SOP?",
  ],
};

export default function ChatWindow({ session }: { session: SessionData }) {
  const firstName = session.displayName.split(" (")[0];
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: `Hi ${firstName}, I'm the ParcelPilot support assistant. How can I help?`,
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);
    setActiveTool("Thinking…");

    try {
      // Skip index 0: the client-only greeting was never actually produced by the
      // model, and Gemini's chat history must start with a 'user' turn.
      const history = nextMessages
        .slice(1, -1)
        .filter((m) => !m.error)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, history }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.error ?? "Something went wrong.", error: true },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
          toolTrace: data.toolTrace,
          proposals: data.proposals,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Network error — please try again.", error: true },
      ]);
    } finally {
      setLoading(false);
      setActiveTool(null);
    }
  }

  const suggestions = SUGGESTIONS_BY_ROLE[session.role] ?? [];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="border-b border-ink-200 bg-white px-6 py-3.5 shrink-0">
        <h1 className="text-[14px] font-semibold text-ink-900">Support chat</h1>
        <p className="text-[12px] text-ink-400 mt-0.5">
          {session.role === "customer"
            ? "Scoped to your account only."
            : "Cross-account access — every lookup is still logged."}
        </p>
      </header>

      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="max-w-2xl mx-auto px-6 py-6 space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div className={m.role === "user" ? "max-w-[80%]" : "max-w-[85%] w-full"}>
                {m.role === "assistant" && (
                  <div className="text-[11px] font-medium text-ink-400 mb-1 ml-0.5 tracking-wide">
                    PARCELPILOT ASSISTANT
                  </div>
                )}
                <div
                  className={
                    m.role === "user"
                      ? "rounded-lg bg-ink-900 text-white px-3.5 py-2.5"
                      : m.error
                      ? "rounded-lg border border-danger-500/30 bg-danger-50 px-3.5 py-2.5"
                      : "rounded-lg border border-ink-200 bg-white px-3.5 py-2.5 shadow-panel"
                  }
                >
                  <p
                    className={`whitespace-pre-wrap text-[13.5px] leading-relaxed ${
                      m.role === "user" ? "text-white" : m.error ? "text-danger-700" : "text-ink-800"
                    }`}
                  >
                    {m.content}
                  </p>

                  {m.toolTrace && m.toolTrace.length > 0 && (
                    <div className="mt-2.5 pt-2.5 border-t border-ink-100 flex flex-wrap gap-1.5">
                      {m.toolTrace.map((t, j) => (
                        <span
                          key={j}
                          title={JSON.stringify(t.args)}
                          className="font-mono text-[10.5px] bg-ink-50 border border-ink-100 text-ink-500 px-1.5 py-0.5 rounded"
                        >
                          {TOOL_LABEL[t.name] ?? t.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {m.proposals && m.proposals.length > 0 && (
                  <div className="mt-2">
                    {m.proposals.map((p) => (
                      <ConfirmationCard key={p.id} proposal={p} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-lg border border-ink-200 bg-white px-3.5 py-2.5 text-[13px] text-ink-500 flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent-500 animate-pulse" />
                {activeTool ?? "Working…"}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-ink-200 bg-white shrink-0">
        <div className="max-w-2xl mx-auto px-6 py-4">
          {messages.length <= 1 && suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="text-[12px] bg-white border border-ink-200 rounded-md px-2.5 py-1.5 text-ink-600 hover:border-accent-400 hover:text-ink-900 transition"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your orders, policies, or open an escalation…"
              className="flex-1 border border-ink-200 rounded-md px-3.5 py-2.5 text-[13.5px] text-ink-900 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-accent-400/40 focus:border-accent-400"
            />
            <button
              type="submit"
              disabled={loading}
              className="bg-ink-900 hover:bg-ink-800 disabled:opacity-40 text-white text-[13px] font-medium px-4 py-2.5 rounded-md transition"
            >
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
