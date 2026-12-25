import { OAuthFeil, byttKode, fornyToken } from "@/lib/oauth";

const ingenCache = { "Cache-Control": "no-store", Pragma: "no-cache" };

/** Token-endepunkt (OAuth 2.1): authorization_code med PKCE, og refresh_token med rotasjon. */
export async function POST(req: Request) {
  let p: Record<string, string>;
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) p = (await req.json()) as Record<string, string>;
    else p = Object.fromEntries(new URLSearchParams(await req.text()));
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400, headers: ingenCache });
  }
  try {
    if (p.grant_type === "authorization_code") return Response.json(await byttKode(p), { headers: ingenCache });
    if (p.grant_type === "refresh_token") return Response.json(await fornyToken(p), { headers: ingenCache });
    throw new OAuthFeil("unsupported_grant_type", "Bare authorization_code og refresh_token støttes");
  } catch (e) {
    if (e instanceof OAuthFeil) {
      return Response.json({ error: e.kode, error_description: e.message }, { status: e.status, headers: ingenCache });
    }
    throw e;
  }
}
