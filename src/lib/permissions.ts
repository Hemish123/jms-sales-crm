import { and, eq, or, type SQL } from "drizzle-orm";
import { leads } from "./db/schema";

export type Role = "admin" | "sales" | "telesales";
export type Actor = { id: string; role: Role; name?: string | null; email: string };

export class ForbiddenError extends Error {
  constructor(msg = "You do not have permission to do that.") {
    super(msg);
  }
}

/** What each role may do. Keep this table as the single source of truth. */
export const CAN = {
  manageUsers: (a: Actor) => a.role === "admin",
  manageSettings: (a: Actor) => a.role === "admin",
  uploadDocuments: (a: Actor) => a.role === "admin" || a.role === "sales",
  reassignLeads: (a: Actor) => a.role === "admin",
  viewAllLeads: (a: Actor) => a.role === "admin",
  /** Commercials, SOWs, invoices and payments: sales + admin. Telesales qualify and hand over. */
  sendCommercials: (a: Actor) => a.role === "admin" || a.role === "sales",
  billing: (a: Actor) => a.role === "admin" || a.role === "sales",
  viewDashboard: (a: Actor) => a.role === "admin",
};

/** Row-level scope for leads: admin sees all, others see leads they own or created. */
export function leadScope(actor: Actor): SQL | undefined {
  if (CAN.viewAllLeads(actor)) return undefined;
  return or(eq(leads.ownerId, actor.id), eq(leads.createdById, actor.id));
}

export function withScope(actor: Actor, cond?: SQL): SQL | undefined {
  const scope = leadScope(actor);
  if (!scope) return cond;
  return cond ? and(scope, cond) : scope;
}

export function assert(ok: boolean, msg?: string): asserts ok {
  if (!ok) throw new ForbiddenError(msg);
}
