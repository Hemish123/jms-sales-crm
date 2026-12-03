import "server-only";
import nodemailer from "nodemailer";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { oauthTokens, users } from "./db/schema";

export type MailAttachment = { filename: string; content: Buffer; contentType: string };
export type OutgoingMail = {
  fromUserId: string;
  to: string;
  cc?: string;
  subject: string;
  html: string;
  attachments?: MailAttachment[];
};

/**
 * Sends mail from the salesperson's own mailbox when possible:
 *   1. Microsoft 365 (Graph sendMail) if they signed in with Microsoft
 *   2. Gmail API if they signed in with Google
 *   3. SMTP fallback (SMTP_* env), with the user as Reply-To
 * In development with no transport configured, mail is logged instead of sent.
 */
export async function sendMail(mail: OutgoingMail): Promise<{ via: string }> {
  const [user] = await db.select().from(users).where(eq(users.id, mail.fromUserId)).limit(1);
  const token = await getFreshToken(mail.fromUserId);

  if (token?.provider === "microsoft-entra-id") {
    await sendViaGraph(token.accessToken, mail);
    return { via: "microsoft365" };
  }
  if (token?.provider === "google") {
    await sendViaGmail(token.accessToken, user?.email ?? "", mail);
    return { via: "gmail" };
  }
  if (process.env.SMTP_HOST) {
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await t.sendMail({
      from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
      replyTo: user?.email,
      to: mail.to,
      cc: mail.cc,
      subject: mail.subject,
      html: mail.html,
      attachments: mail.attachments,
    });
    return { via: "smtp" };
  }
  if (process.env.NODE_ENV !== "production") {
    console.log("[mail:dev] would send", { to: mail.to, subject: mail.subject, files: mail.attachments?.map((a) => a.filename) });
    return { via: "dev-log" };
  }
  throw new Error("No mail transport available. Sign in with Microsoft/Google or configure SMTP.");
}

async function getFreshToken(userId: string) {
  const [t] = await db.select().from(oauthTokens).where(eq(oauthTokens.userId, userId)).limit(1);
  if (!t?.accessToken) return null;
  const fresh = t.expiresAt && t.expiresAt.getTime() > Date.now() + 60_000;
  if (fresh) return { provider: t.provider, accessToken: t.accessToken };
  if (!t.refreshToken) return null;

  const isMs = t.provider === "microsoft-entra-id";
  const tokenUrl = isMs
    ? `${(process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER ?? "").replace(/\/v2\.0\/?$/, "")}/oauth2/v2.0/token`
    : "https://oauth2.googleapis.com/token";
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: t.refreshToken,
    client_id: (isMs ? process.env.AUTH_MICROSOFT_ENTRA_ID_ID : process.env.AUTH_GOOGLE_ID) ?? "",
    client_secret: (isMs ? process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET : process.env.AUTH_GOOGLE_SECRET) ?? "",
  });
  if (isMs) body.set("scope", "offline_access Mail.Send User.Read");
  const res = await fetch(tokenUrl, { method: "POST", body });
  if (!res.ok) {
    console.error("token refresh failed", res.status, await res.text());
    return null;
  }
  const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  await db
    .update(oauthTokens)
    .set({
      accessToken: j.access_token,
      refreshToken: j.refresh_token ?? t.refreshToken,
      expiresAt: new Date(Date.now() + j.expires_in * 1000),
      updatedAt: new Date(),
    })
    .where(eq(oauthTokens.userId, userId));
  return { provider: t.provider, accessToken: j.access_token };
}

function splitAddrs(s?: string) {
  return (s ?? "")
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

async function sendViaGraph(accessToken: string, mail: OutgoingMail) {
  const res = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        subject: mail.subject,
        body: { contentType: "HTML", content: mail.html },
        toRecipients: splitAddrs(mail.to).map((address) => ({ emailAddress: { address } })),
        ccRecipients: splitAddrs(mail.cc).map((address) => ({ emailAddress: { address } })),
        attachments: (mail.attachments ?? []).map((a) => ({
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: a.filename,
          contentType: a.contentType,
          contentBytes: a.content.toString("base64"),
        })),
      },
      saveToSentItems: true,
    }),
  });
  if (!res.ok) throw new Error(`Microsoft 365 send failed (${res.status}): ${await res.text()}`);
}

async function sendViaGmail(accessToken: string, from: string, mail: OutgoingMail) {
  // Build a raw MIME message with nodemailer's stream transport, then post it to Gmail.
  const t = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
  const info = await t.sendMail({
    from,
    to: mail.to,
    cc: mail.cc,
    subject: mail.subject,
    html: mail.html,
    attachments: mail.attachments,
  });
  const raw = (info.message as Buffer).toString("base64url");
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  if (!res.ok) throw new Error(`Gmail send failed (${res.status}): ${await res.text()}`);
}

/** Plain text (with blank-line paragraphs) → simple HTML email body. */
export function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
