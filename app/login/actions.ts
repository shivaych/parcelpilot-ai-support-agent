"use server";

import { redirect } from "next/navigation";
import { getPersona } from "@/lib/personas";
import { setSessionCookie } from "@/lib/auth/session";

export async function loginAsPersona(formData: FormData) {
  const personaId = String(formData.get("personaId") ?? "");
  const persona = getPersona(personaId);
  if (!persona) {
    throw new Error("Unknown persona");
  }
  await setSessionCookie({
    personaId: persona.persona_id,
    displayName: persona.display_name,
    role: persona.role,
    accountId: persona.account_id,
  });
  redirect("/chat");
}
