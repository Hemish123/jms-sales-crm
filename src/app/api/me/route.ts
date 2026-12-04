import { handleApi, requireApiActor } from "@/lib/api-helpers";

export async function GET() {
  return handleApi(async () => {
    const actor = await requireApiActor();
    return actor;
  });
}

