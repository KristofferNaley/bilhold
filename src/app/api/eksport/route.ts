import { hentBruker } from "@/lib/auth";
import { eksportZip } from "@/lib/eksport";
import { iDag } from "@/lib/dato";

/** Last ned egne data. Tar aldri en bruker-id fra forespørselen. */
export async function GET() {
  const bruker = await hentBruker();
  if (!bruker) return new Response("Ikke innlogget", { status: 401 });
  return new Response(await eksportZip(bruker.id), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="bilhold-${iDag()}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}
