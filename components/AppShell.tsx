"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import type { SessionData } from "@/lib/auth/session";

const ROLE_LABEL: Record<string, string> = {
  customer: "Customer",
  agent: "Support Agent",
  manager: "Support Manager",
};

function Mark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7Z" stroke="#eea06c" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M4 8.5 12 13l8-4.5M12 13v7" stroke="#eea06c" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export default function AppShell({
  session,
  children,
}: {
  session: SessionData;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isStaff = session.role === "agent" || session.role === "manager";

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navItem = (href: string, label: string) => {
    const active = pathname === href;
    return (
      <Link
        href={href}
        className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition ${
          active
            ? "bg-ink-800 text-white"
            : "text-ink-300 hover:bg-ink-900 hover:text-ink-100"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-accent-400" : "bg-ink-600"}`} />
        {label}
      </Link>
    );
  };

  return (
    <div className="flex min-h-screen">
      <aside className="w-60 shrink-0 bg-ink-950 flex flex-col">
        <div className="flex items-center gap-2 px-4 pt-5 pb-4 border-b border-ink-800">
          <Mark />
          <span className="font-display font-semibold text-white text-[15px] tracking-tight">
            ParcelPilot
          </span>
        </div>

        <nav className="flex flex-col gap-1 px-3 pt-4">
          {navItem("/chat", "Support chat")}
          {isStaff && navItem("/insights", "Proactive detection")}
        </nav>

        <div className="mt-auto px-3 pb-4">
          <div className="rounded-md border border-ink-800 bg-ink-900 px-3 py-2.5 mb-2">
            <p className="text-[13px] font-medium text-ink-100 truncate">{session.displayName}</p>
            <p className="text-[11px] text-ink-400 mt-0.5">{ROLE_LABEL[session.role]}</p>
          </div>
          <button
            onClick={logout}
            className="w-full text-left text-[13px] text-ink-400 hover:text-ink-100 px-3 py-1.5 transition"
          >
            Switch persona
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 bg-ink-50">{children}</div>
    </div>
  );
}
