import { listPersonas } from "@/lib/personas";
import { loginAsPersona } from "./actions";

const ROLE_LABEL: Record<string, string> = {
  customer: "Customer",
  agent: "Support Agent",
  manager: "Support Manager",
};

function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7Z" stroke="#eea06c" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M4 8.5 12 13l8-4.5M12 13v7" stroke="#eea06c" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export default function LoginPage() {
  const personas = listPersonas();
  const customers = personas.filter((p) => p.role === "customer");
  const staff = personas.filter((p) => p.role !== "customer");
  const empty = personas.length === 0;

  return (
    <main className="min-h-screen flex">
      <div className="hidden lg:flex w-[360px] shrink-0 bg-ink-950 flex-col justify-between px-10 py-12">
        <div className="flex items-center gap-2.5">
          <Mark />
          <span className="font-display font-semibold text-white text-lg tracking-tight">
            ParcelPilot
          </span>
        </div>
        <div>
          <p className="text-ink-300 text-[15px] leading-relaxed">
            Support &amp; internal operations assistant for ParcelPilot's shipping accounts —
            grounded in policy, scoped by account, and never writes without confirmation.
          </p>
          <p className="text-ink-500 text-[12px] mt-6 font-mono">
            CalQuity assessment build &middot; demo environment
          </p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 py-16 bg-white">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <Mark />
            <span className="font-display font-semibold text-ink-900 text-lg">ParcelPilot</span>
          </div>

          <h1 className="text-[19px] font-semibold text-ink-900">Choose a workspace</h1>
          <p className="text-ink-400 text-[13px] mt-1 mb-7">
            Demo login — no password. Each persona demonstrates a different access-control scope.
          </p>

          {empty ? (
            <div className="border border-warning-500/40 bg-warning-50 rounded-md p-4 text-warning-700 text-[13px]">
              No personas found. Run <code className="bg-white/60 px-1 rounded font-mono">npm run seed</code>{" "}
              to initialize the database before logging in.
            </div>
          ) : (
            <div className="space-y-6">
              <section>
                <h2 className="text-[11px] font-semibold text-ink-400 uppercase tracking-wider mb-2">
                  Customers
                </h2>
                <div className="border border-ink-200 rounded-md divide-y divide-ink-100 overflow-hidden">
                  {customers.map((p) => (
                    <PersonaRow key={p.persona_id} persona={p} />
                  ))}
                </div>
              </section>

              <section>
                <h2 className="text-[11px] font-semibold text-ink-400 uppercase tracking-wider mb-2">
                  Staff
                </h2>
                <div className="border border-ink-200 rounded-md divide-y divide-ink-100 overflow-hidden">
                  {staff.map((p) => (
                    <PersonaRow key={p.persona_id} persona={p} />
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function PersonaRow({
  persona,
}: {
  persona: { persona_id: string; display_name: string; role: string; description: string };
}) {
  return (
    <form action={loginAsPersona}>
      <input type="hidden" name="personaId" value={persona.persona_id} />
      <button
        type="submit"
        className="w-full text-left px-4 py-3 hover:bg-ink-50 transition group"
      >
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-medium text-ink-900">{persona.display_name}</span>
          <span className="text-[10.5px] font-medium text-ink-400 border border-ink-200 px-1.5 py-0.5 rounded group-hover:border-accent-400 group-hover:text-accent-600">
            {ROLE_LABEL[persona.role]}
          </span>
        </div>
        <p className="text-[12px] text-ink-400 mt-0.5 leading-snug">{persona.description}</p>
      </button>
    </form>
  );
}
