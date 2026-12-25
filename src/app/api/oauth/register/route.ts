import { OAuthFeil, registrerKlient } from "@/lib/oauth";

/** RFC 7591: dynamisk klientregistrering. Gir bare en klient-id; tokens krever godkjenning med passord. */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "invalid_client_metadata", error_description: "Ugyldig JSON" }, { status: 400 });
  }
  try {
    const k = await registrerKlient(body.redirect_uris, body.client_name);
    return Response.json(
      {
        client_id: k.id,
        client_id_issued_at: Math.floor(k.opprettet.getTime() / 1000),
        client_name: k.navn,
        redirect_uris: k.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof OAuthFeil) return Response.json({ error: e.kode, error_description: e.message }, { status: 400 });
    throw e;
  }
}
