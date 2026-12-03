import "server-only";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { followUps, invoices, leads, users } from "../db/schema";
import { withScope, type Actor } from "../permissions";

/** Numbers for the dashboard and for "how are we doing?" questions in chat. Admin sees the team; others see their own. */
export async function pipelineSummary(actor: Actor, days = 30) {
  const sinceDate = new Date(Date.now() - days * 86_400_000);
  const since = sinceDate.toISOString();
  const scope = withScope(actor);

  const byStage = await db
    .select({ stage: leads.stage, count: sql<number>`count(*)::int`, value: sql<number>`coalesce(sum(${leads.estimatedValue}),0)::float` })
    .from(leads)
    .where(scope)
    .groupBy(leads.stage);

  const byTemperature = await db
    .select({ temperature: leads.temperature, count: sql<number>`count(*)::int` })
    .from(leads)
    .where(withScope(actor, sql`${leads.stage} not in ('won','lost')`))
    .groupBy(leads.temperature);

  const byOwner = await db
    .select({
      ownerId: leads.ownerId,
      name: users.name,
      role: users.role,
      total: sql<number>`count(*)::int`,
      newInPeriod: sql<number>`count(*) filter (where ${leads.createdAt} >= ${since}::timestamptz)::int`,
      won: sql<number>`count(*) filter (where ${leads.stage} = 'won')::int`,
      lost: sql<number>`count(*) filter (where ${leads.stage} = 'lost')::int`,
      openValue: sql<number>`coalesce(sum(${leads.estimatedValue}) filter (where ${leads.stage} not in ('won','lost')),0)::float`,
    })
    .from(leads)
    .innerJoin(users, eq(users.id, leads.ownerId))
    .where(scope)
    .groupBy(leads.ownerId, users.name, users.role);

  const [newLeads] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(leads)
    .where(withScope(actor, gte(leads.createdAt, sinceDate)));

  const visibleLeadIds = db.select({ id: leads.id }).from(leads).where(scope);
  const [billing] = await db
    .select({
      invoiced: sql<number>`coalesce(sum(${invoices.total}) filter (where ${invoices.issueDate} >= ${since.slice(0, 10)}),0)::float`,
      collected: sql<number>`coalesce(sum(${invoices.amountPaid}),0)::float`,
      outstanding: sql<number>`coalesce(sum(${invoices.total} - ${invoices.amountPaid}) filter (where ${invoices.status} in ('sent','partially_paid')),0)::float`,
      overdue: sql<number>`coalesce(sum(${invoices.total} - ${invoices.amountPaid}) filter (where ${invoices.status} in ('sent','partially_paid') and ${invoices.dueDate} < current_date),0)::float`,
    })
    .from(invoices)
    .where(inArray(invoices.leadId, visibleLeadIds));

  const fuConds = [eq(followUps.done, false), lt(followUps.dueAt, new Date())];
  if (actor.role !== "admin") fuConds.push(eq(followUps.assigneeId, actor.id));
  const [overdueFollowUps] = await db.select({ n: sql<number>`count(*)::int` }).from(followUps).where(and(...fuConds));

  const won = byStage.find((s) => s.stage === "won")?.count ?? 0;
  const lost = byStage.find((s) => s.stage === "lost")?.count ?? 0;
  return {
    periodDays: days,
    newLeads: newLeads.n,
    byStage,
    byTemperature,
    byOwner,
    winRate: won + lost ? Math.round((won / (won + lost)) * 100) : null,
    openPipelineValue: byStage.filter((s) => s.stage !== "won" && s.stage !== "lost").reduce((a, s) => a + s.value, 0),
    billing,
    overdueFollowUps: overdueFollowUps.n,
  };
}
