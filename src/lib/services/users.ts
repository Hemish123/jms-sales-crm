import "server-only";
import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "../db";
import { users } from "../db/schema";
import { sendMail, textToHtml } from "../mail";
import { CAN, assert, type Actor, type Role } from "../permissions";
import { getCompany } from "./settings";

const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  sales: "Salesperson",
  telesales: "Telesales executive",
};

async function resolveAppUrl(): Promise<string> {
  const configured = process.env.APP_URL ?? process.env.AUTH_URL;
  if (configured) return configured.replace(/\/$/, "");
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
      return `${proto}://${host}`.replace(/\/$/, "");
    }
  } catch {
    // Outside a request context; fall back to local URL.
  }
  return "http://localhost:3000";
}

export async function listUsers() {
  return db.select().from(users).orderBy(asc(users.name));
}

/** Admin adds a teammate and emails them a welcome invite with the environment's sign-in link. */
export async function inviteUser(actor: Actor, input: { email: string; name?: string; role: Role; phone?: string }) {
  assert(CAN.manageUsers(actor), "Only the master admin can add users.");
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address.");
  const [user] = await db
    .insert(users)
    .values({ email, name: input.name?.trim() || null, role: input.role, phone: input.phone?.trim() || null })
    .onConflictDoUpdate({ target: users.email, set: { role: input.role, active: true } })
    .returning();

  const loginUrl = `${await resolveAppUrl()}/login`;
  let emailSent = false;
  let via: string | null = null;
  let emailError: string | null = null;

  try {
    const company = await getCompany();
    const greeting = user.name ? `Hi ${user.name},` : "Hello,";
    const inviter = actor.name ? `${actor.name} (${actor.email})` : actor.email;
    const body =
      `${greeting}\n\n` +
      `Welcome to ${company.name} Sales CRM! ${inviter} has added you as ${ROLE_LABEL[user.role]}.\n\n` +
      `Sign in to the platform here using your work account (${user.email}):\n` +
      `${loginUrl}\n\n` +
      `Thank you,\n${company.name}`;

    const sent = await sendMail({
      fromUserId: actor.id,
      to: user.email,
      subject: `Welcome to ${company.name} Sales CRM`,
      html: textToHtml(body).replace(loginUrl, `<a href="${loginUrl}">${loginUrl}</a>`),
    });
    via = sent.via;
    emailSent = true;
  } catch (err) {
    emailError = err instanceof Error ? err.message : "Failed to send welcome email.";
    console.error("welcome email failed", { to: user.email }, err);
  }

  return { user, loginUrl, emailSent, via, emailError };
}

export async function updateUser(actor: Actor, id: string, patch: { role?: Role; active?: boolean; name?: string; phone?: string }) {
  assert(CAN.manageUsers(actor), "Only the master admin can change users.");
  if (id === actor.id && (patch.active === false || (patch.role && patch.role !== "admin")))
    throw new Error("You cannot demote or deactivate yourself.");
  const [u] = await db.update(users).set(patch).where(eq(users.id, id)).returning();
  return u;
}
