import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveUser, saveOAuthTokens } from "@/lib/auth";
import { signMobileJwt, verifyOidcIdToken } from "@/lib/mobile-jwt";
import { parseJson, apiError } from "@/lib/api-helpers";

const Body = z.object({
  provider: z.enum(["microsoft-entra-id", "google"]),
  idToken: z.string().min(1),
  accessToken: z.string().min(1).optional(),
  refreshToken: z.string().min(1).optional(),
});

function jwtExpiry(token?: string): Date | null {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { exp?: number };
    return typeof payload.exp === "number" ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const data = await parseJson(req, Body);
    let profile: { email: string; name: string | null };
    try {
      profile = await verifyOidcIdToken(data.provider, data.idToken);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid token" }, { status: 401 });
    }

    const user = await resolveUser(profile.email, profile.name);
    if (!user) {
      return NextResponse.json(
        { error: "Your account hasn't been added yet. Ask your admin to add your email on the Users page." },
        { status: 403 },
      );
    }

    if (data.accessToken) {
      await saveOAuthTokens(user.id, {
        provider: data.provider,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken ?? null,
        expiresAt: jwtExpiry(data.accessToken),
      });
    }

    const { token, expiresIn } = signMobileJwt(user.id, user.role);
    return NextResponse.json({
      token,
      expiresIn,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

