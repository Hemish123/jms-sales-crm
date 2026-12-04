import "server-only";
import NextAuth, { type NextAuthConfig } from "next-auth";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { users, oauthTokens } from "./db/schema";
import type { Actor } from "./permissions";
import { verifyMobileJwt } from "./mobile-jwt";

function getAdminEmails() {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Who may sign in:
 *  - anyone listed in ADMIN_EMAILS (auto-created as master admin on first login)
 *  - any active user the admin has added on the Users page
 * Everyone else is rejected, even with a valid Microsoft/Google account.
 */
export async function resolveUser(email: string, name?: string | null, image?: string | null) {
  const lower = email.toLowerCase();
  const [existing] = await db.select().from(users).where(eq(users.email, lower)).limit(1);
  if (existing) {
    if (!existing.active) return null;
    await db
      .update(users)
      .set({ lastLoginAt: new Date(), name: existing.name ?? name ?? null, image: image ?? existing.image })
      .where(eq(users.id, existing.id));
    return existing;
  }
  if (getAdminEmails().includes(lower)) {
    const [created] = await db
      .insert(users)
      .values({ email: lower, name: name ?? lower, image, role: "admin", lastLoginAt: new Date() })
      .returning();
    return created;
  }
  return null;
}

const providers: NextAuthConfig["providers"] = [];

if (process.env.AUTH_MICROSOFT_ENTRA_ID_ID) {
  providers.push(
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
      issuer: process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER, // https://login.microsoftonline.com/<tenant-id>/v2.0
      authorization: {
        params: { scope: "openid profile email offline_access User.Read Mail.Send" },
      },
      async profile(profile, tokens) {
        let image: string | null = null;
        if (tokens.access_token) {
          try {
            const r = await fetch("https://graph.microsoft.com/v1.0/me/photos/48x48/$value", {
              headers: { Authorization: `Bearer ${tokens.access_token}` },
            });
            if (r.ok) {
              const buf = Buffer.from(await r.arrayBuffer());
              image = `data:image/jpeg;base64,${buf.toString("base64")}`;
            }
          } catch {}
        }
        return {
          id: profile.sub,
          name: profile.name ?? null,
          // Entra ID v2.0 tokens often omit `email` unless enabled as an optional claim; fall back to UPN/username.
          email: profile.email ?? profile.preferred_username ?? profile.upn ?? null,
          image,
        };
      },
    }),
  );
}

if (process.env.AUTH_GOOGLE_ID) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: {
        params: {
          scope: "openid email profile https://www.googleapis.com/auth/gmail.send",
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
  );
}

// Local development only: sign in with just an email. Never enable in production.
if (process.env.DEV_LOGIN === "true" && process.env.NODE_ENV !== "production") {
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev login",
      credentials: { email: { label: "Email", type: "email" } },
      async authorize(creds) {
        const email = String(creds?.email ?? "");
        if (!email) return null;
        const u = await resolveUser(email);
        return u ? { id: u.id, email: u.email, name: u.name } : null;
      },
    }),
  );
}

export async function saveOAuthTokens(
  userId: string,
  tokenData: { provider: string; accessToken: string; refreshToken?: string | null; expiresAt?: Date | null },
) {
  const values = {
    provider: tokenData.provider,
    accessToken: tokenData.accessToken,
    refreshToken: tokenData.refreshToken ?? null,
    expiresAt: tokenData.expiresAt ?? null,
    updatedAt: new Date(),
  };
  await db
    .insert(oauthTokens)
    .values({ userId, ...values })
    .onConflictDoUpdate({
      target: oauthTokens.userId,
      set: {
        ...values,
        // Keep any existing refresh token when a provider omits it on re-auth.
        refreshToken: tokenData.refreshToken ?? sql`${oauthTokens.refreshToken}`,
      },
    });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  trustHost: true,
  callbacks: {
    async signIn({ user, account }) {
      if (!user.email) {
        console.warn("[auth] signIn rejected: provider returned no email for user", { provider: account?.provider });
        return false;
      }
      const u = await resolveUser(user.email, user.name, user.image);
      if (!u) {
        console.warn("[auth] signIn rejected: not invited or inactive", {
          email: user.email,
          adminEmailsCount: getAdminEmails().length,
        });
        return "/login?error=NotInvited";
      }
      // Keep the OAuth tokens so mail can go from the user's own mailbox.
      if (account && account.provider !== "dev" && account.access_token) {
        await saveOAuthTokens(u.id, {
          provider: account.provider,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          expiresAt: account.expires_at ? new Date(account.expires_at * 1000) : null,
        });
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const [u] = await db.select().from(users).where(eq(users.email, user.email.toLowerCase())).limit(1);
        if (u) {
          token.uid = u.id;
          token.role = u.role;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid) {
        (session.user as { id?: string }).id = token.uid as string;
        (session.user as { role?: string }).role = token.role as string;
      }
      return session;
    },
  },
});

/** Re-reads the user from the DB so role changes and deactivation apply immediately. */
export async function getActor(): Promise<Actor | null> {
  let id: string | undefined;
  const authz = (await headers()).get("authorization");
  if (authz?.startsWith("Bearer ")) {
    id = verifyMobileJwt(authz.slice(7).trim())?.uid;
  } else {
    const session = await auth();
    id = (session?.user as { id?: string } | undefined)?.id;
  }
  if (!id) return null;
  const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!u || !u.active) return null;
  return { id: u.id, role: u.role, name: u.name, email: u.email };
}

export async function requireActor(): Promise<Actor> {
  const a = await getActor();
  if (!a) redirect("/login");
  return a;
}

export const enabledProviders = {
  microsoft: !!process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
  google: !!process.env.AUTH_GOOGLE_ID,
  dev: process.env.DEV_LOGIN === "true" && process.env.NODE_ENV !== "production",
};
