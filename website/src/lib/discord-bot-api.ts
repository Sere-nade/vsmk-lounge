import { NextResponse } from "next/server";

export function verifyDiscordBotSecret(request: Request): NextResponse | null {
  const expected = process.env.DISCORD_BOT_SECRET;
  if (!expected) {
    return NextResponse.json({ error: "Discord bot API is not configured." }, { status: 500 });
  }

  const provided = request.headers.get("x-discord-bot-secret");
  if (provided !== expected) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  return null;
}

export function siteUrlFromRequest(request: Request): string {
  const configured = process.env.PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`.replace(/\/+$/, "");
  }

  return new URL(request.url).origin.replace(/\/+$/, "");
}
