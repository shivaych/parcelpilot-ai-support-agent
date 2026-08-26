import { getDb } from "./db";
import type { Role } from "./auth/session";

export interface Persona {
  persona_id: string;
  display_name: string;
  role: Role;
  account_id: string | null;
  description: string;
}

export function listPersonas(): Persona[] {
  const db = getDb();
  return db.prepare(`SELECT * FROM personas ORDER BY role = 'customer' DESC, account_id`).all() as Persona[];
}

export function getPersona(personaId: string): Persona | undefined {
  const db = getDb();
  return db.prepare(`SELECT * FROM personas WHERE persona_id = ?`).get(personaId) as Persona | undefined;
}
