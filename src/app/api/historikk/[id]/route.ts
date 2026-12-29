import { readFile } from "node:fs/promises";
import { hentBruker } from "@/lib/auth";
import { hentBil } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { alleDokumenter, historikkFilnavn, historikkModell } from "@/lib/historikk-modell";
import { beskjaerBilbilde, lagHistorikkPdf } from "@/lib/historikk-pdf";
import { absoluttSti } from "@/lib/uploads";

/** Historikken som PDF. ?vedlegg=<id> (kan gjentas) velger vedleggene som følger med, ?belop=0 skjuler beløpene. */
export async function GET(req: Request, ctx: RouteContext<"/api/historikk/[id]">) {
  const bruker = await hentBruker();
  if (!bruker) return new Response("Ikke innlogget", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Ugyldig id", { status: 400 });
  const idag = iDag();
  const d = await hentBil(id, bruker.id, idag);
  if (!d) return new Response("Ikke funnet", { status: 404 });

  const sp = new URL(req.url).searchParams;
  const modell = historikkModell({ ...d, avlesninger: d.kmPunkter, naaKm: d.okonomi.naaKm }, idag);
  // Bare vedlegg som hører til historikken for denne bilen kan velges
  const onsket = new Set(sp.getAll("vedlegg").map(Number));
  const valgte = new Set(alleDokumenter(modell).map((x) => x.id).filter((x) => onsket.has(x)));
  const filer = new Map(d.vedlegg.map((v) => [v.id, v]));

  const hoved = d.bil.hovedbildeId != null ? filer.get(d.bil.hovedbildeId) : undefined;
  const bilbilde = hoved
    ? await readFile(absoluttSti(hoved.thumbFilsti ?? hoved.filsti))
        .then((b) => beskjaerBilbilde(b, d.bil.hovedbildeFokusX, d.bil.hovedbildeFokusY))
        .catch(() => null)
    : null;

  const pdf = await lagHistorikkPdf(modell, {
    medBelop: sp.get("belop") !== "0",
    valgte,
    bilbilde,
    hentFil: (vid) => readFile(absoluttSti(filer.get(vid)!.filsti)),
  });
  const navn = historikkFilnavn(d.bil.regnr, idag);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `attachment; filename="${navn.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(navn)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
