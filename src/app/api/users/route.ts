import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import * as usersSvc from "@/lib/services/users";

const Body = z.object({
  email: z.string().email(),
  name: z.string().optional(),
  role: z.enum(["admin", "sales", "telesales"]).default("sales"),
  phone: z.string().optional(),
});

export async function GET() {
  return handleApi(async () => {
    await requireApiActor();
    const users = await usersSvc.listUsers();
    return { users };
  });
}

export async function POST(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const body = await parseJson(req, Body);
    const user = await usersSvc.inviteUser(actor, body);
    return { user };
  }, 201);
}

