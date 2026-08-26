import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import ChatWindow from "@/components/ChatWindow";
import AppShell from "@/components/AppShell";

export default async function ChatPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <AppShell session={session}>
      <ChatWindow session={session} />
    </AppShell>
  );
}
