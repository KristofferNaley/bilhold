import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { lagMcpServer } from "@/lib/mcp/server";
import { offentligUrl, verifiserAccess } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** 401 som peker klienten til OAuth-metadata (RFC 9728), slik claude.ai forventer. */
function ikkeAutorisert(req: Request) {
  const base = offentligUrl(req);
  return new Response(JSON.stringify({ error: "invalid_token", error_description: "Mangler eller ugyldig tilgangstoken" }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/api/mcp"`,
    },
  });
}

/** Tilstandsløs Streamable HTTP: ny server og transport per forespørsel. */
async function handle(req: Request): Promise<Response> {
  const auth = await verifiserAccess(req.headers.get("authorization"));
  if (!auth) return ikkeAutorisert(req);

  const server = lagMcpServer(offentligUrl(req), auth.userId);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, {
      authInfo: { token: auth.token, clientId: auth.clientId, scopes: ["bilhold"] },
    });
  } finally {
    // Svaret er ferdig bygget (enableJsonResponse), så serveren kan lukkes
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
