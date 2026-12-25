import { mcpUrl, offentligUrl } from "@/lib/oauth";

/** RFC 9728: metadata for MCP-ressursen. Svarer både på roten og på /api/mcp-suffikset. */
export function GET(req: Request) {
  const base = offentligUrl(req);
  return Response.json(
    {
      resource: mcpUrl(base),
      authorization_servers: [base],
      scopes_supported: ["bilhold"],
      bearer_methods_supported: ["header"],
      resource_name: "Bilhold",
    },
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
