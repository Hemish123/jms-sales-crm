import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

/** Reads ANTHROPIC_API_KEY (and optional ANTHROPIC_WORKSPACE_ID) from the environment. */
export const anthropic = new Anthropic({
  ...(process.env.ANTHROPIC_WORKSPACE_ID
    ? { defaultHeaders: { "anthropic-workspace-id": process.env.ANTHROPIC_WORKSPACE_ID } }
    : {}),
});

export const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5";

/**
 * Server-side refusal fallback: if a safety classifier declines a request, the API re-runs it on
 * Anthropic's recommended fallback model inside the same call. Remove these two lines to opt out.
 */
export const FALLBACK: { betas: Anthropic.Beta.AnthropicBeta[]; fallbacks: "default" } = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};

export class AiRefusalError extends Error {
  constructor() {
    super("The AI declined this request. Please rephrase or fill the form manually.");
  }
}

/** Free-text generation (email drafts, proposal bodies). */
export async function generateText(opts: {
  system: string;
  prompt: string;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<string> {
  const res = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    output_config: { effort: opts.effort ?? "medium" },
    messages: [{ role: "user", content: opts.prompt }],
    ...FALLBACK,
  });
  if (res.stop_reason === "refusal") throw new AiRefusalError();
  return res.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("")
    .trim();
}

/** Structured extraction validated against a Zod schema. */
export async function extract<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  content: Anthropic.Beta.BetaContentBlockParam[];
  effort?: "low" | "medium" | "high";
}): Promise<z.infer<S>> {
  const res = await anthropic.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: opts.system,
    output_config: { effort: opts.effort ?? "low", format: betaZodOutputFormat(opts.schema) },
    messages: [{ role: "user", content: opts.content }],
    ...FALLBACK,
  });
  if (res.stop_reason === "refusal") throw new AiRefusalError();
  if (res.parsed_output == null) throw new Error("Could not read a structured answer from the AI.");
  return res.parsed_output as z.infer<S>;
}
