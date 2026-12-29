import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, fornyetToken, lesSession, sessionCookie } from "./lib/session";

/**
 * 1. Bak Cloudflare: send vanlig HTTP videre til HTTPS (passord og cookie skal aldri gå ukryptert).
 * 2. Send uinnloggede brukere til /login. Server actions og route handlers sjekker i tillegg selv.
 */
export async function proxy(req: NextRequest) {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (proto === "http" && req.headers.has("cf-ray")) {
    const url = req.nextUrl.clone();
    url.protocol = "https:";
    url.host = req.headers.get("host") ?? url.host;
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  const sti = req.nextUrl.pathname;
  // Egen autentisering: innlogging, OAuth (passord på godkjenningssiden) og MCP (Bearer-token)
  if (
    sti === "/login" ||
    sti === "/oppsett" ||
    sti === "/oauth/authorize" ||
    sti === "/api/mcp" ||
    sti.startsWith("/invitasjon/") ||
    sti.startsWith("/last-opp/") ||
    sti === "/api/opplasting" ||
    sti.startsWith("/api/oauth/") ||
    sti.startsWith("/.well-known/")
  ) {
    return NextResponse.next();
  }
  const session = await lesSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) {
    const res = NextResponse.next();
    // Bare ved sidevisning: en server action kan være utlogging, og da skal cookien bli borte
    const nytt = req.method === "GET" && !sti.startsWith("/api/") ? await fornyetToken(session) : null;
    if (nytt) res.cookies.set(SESSION_COOKIE, nytt, sessionCookie(proto === "https"));
    return res;
  }

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ feil: "Ikke innlogget" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  const neste = req.nextUrl.pathname + req.nextUrl.search;
  if (neste !== "/") url.searchParams.set("neste", neste);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|sw.js|apple-touch-icon.png|ikoner/).*)"],
};
