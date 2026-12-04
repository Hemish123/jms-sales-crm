import { NextResponse } from "next/server";
import type { z } from "zod";
import { getActor } from "./auth";
import { ForbiddenError, type Actor } from "./permissions";

export class UnauthorizedError extends Error {
  constructor(msg = "Not signed in") {
    super(msg);
  }
}

export class BadRequestError extends Error {}

export async function requireApiActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw new UnauthorizedError();
  return actor;
}

export async function parseJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new BadRequestError("Invalid JSON body.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new BadRequestError(first ? `${first.path.join(".") || "body"}: ${first.message}` : "Bad request");
  }
  return parsed.data;
}

export function apiError(err: unknown) {
  if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
  if (err instanceof ForbiddenError) return NextResponse.json({ error: err.message }, { status: 403 });
  if (err instanceof BadRequestError) return NextResponse.json({ error: err.message }, { status: 400 });
  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    const status = lower.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: err.message }, { status });
  }
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export async function handleApi<T>(fn: () => Promise<T>, status = 200) {
  try {
    const data = await fn();
    return NextResponse.json(data, { status });
  } catch (err) {
    return apiError(err);
  }
}

