import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";
import { CAN, assert, type Actor, type Role } from "../permissions";

export async function listUsers() {
  return db.select().from(users).orderBy(asc(users.name));
}

/** Admin adds a teammate. They can then sign in with Microsoft or Google using this email. */
export async function inviteUser(actor: Actor, input: { email: string; name?: string; role: Role; phone?: string }) {
  assert(CAN.manageUsers(actor), "Only the master admin can add users.");
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address.");
  const [u] = await db
    .insert(users)
    .values({ email, name: input.name?.trim() || null, role: input.role, phone: input.phone?.trim() || null })
    .onConflictDoUpdate({ target: users.email, set: { role: input.role, active: true } })
    .returning();
  return u;
}

export async function updateUser(actor: Actor, id: string, patch: { role?: Role; active?: boolean; name?: string; phone?: string }) {
  assert(CAN.manageUsers(actor), "Only the master admin can change users.");
  if (id === actor.id && (patch.active === false || (patch.role && patch.role !== "admin")))
    throw new Error("You cannot demote or deactivate yourself.");
  const [u] = await db.update(users).set(patch).where(eq(users.id, id)).returning();
  return u;
}
