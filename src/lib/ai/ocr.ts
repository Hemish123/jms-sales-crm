import "server-only";
import { z } from "zod";
import { extract } from "./client";

export const CardSchema = z.object({
  contactName: z.string().describe("Full name of the person on the card, empty string if none"),
  designation: z.string().describe("Job title, empty string if none"),
  companyName: z.string().describe("Company name, empty string if none"),
  email: z.string().describe("Primary email, empty string if none"),
  phone: z.string().describe("Primary mobile/phone with country code if printed, empty string if none"),
  website: z.string().describe("Website, empty string if none"),
  city: z.string().describe("City from the address, empty string if none"),
  address: z.string().describe("Full postal address, empty string if none"),
  gstin: z.string().describe("GSTIN if printed, empty string if none"),
});
export type CardData = z.infer<typeof CardSchema>;

/** Reads a business-card photo (front, optionally back) into lead fields. */
export async function readBusinessCard(images: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }[]) {
  return extract({
    schema: CardSchema,
    system:
      "You read business cards for a CRM. Copy text exactly as printed; do not guess or invent values. " +
      "If a field is not on the card, return an empty string for it.",
    content: [
      ...images.map((img) => ({
        type: "image" as const,
        source: { type: "base64" as const, media_type: img.mediaType, data: img.data },
      })),
      { type: "text", text: "Extract the contact details from this business card." },
    ],
  });
}
