import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { findDuplicates } from "@/lib/services/leads";

export async function GET(req: Request) {
  return handleApi(async () => {
    await requireApiActor();
    const url = new URL(req.url);
    const duplicates = await findDuplicates(url.searchParams.get("email"), url.searchParams.get("phone"));
    return { duplicates };
  });
}

