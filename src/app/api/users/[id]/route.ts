import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { updateUser } from "@/lib/services/users";

const Body = z.object({
  role: z.enum(["admin", "sales", "telesales"]).optional(),
  active: z.boolean().optional(),
  name: z.string().optional(),
  phone: z.string().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const user = await updateUser(actor, id, body);
    return { user };
  });
}

