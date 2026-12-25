import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { hentBruker } from "@/lib/auth";
import { krevVedlegg } from "@/lib/tilgang";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { erHeic, heicTilJpeg } from "@/lib/bilde";
import { dokumentNavn } from "@/lib/dokumentnavn";
import { absoluttSti, filFinnes } from "@/lib/uploads";

/**
 * Serverer opplastede filer bare til brukere med tilgang til bilen filen hører til.
 * ?thumb=1 gir miniatyrbilde, ?last=1 tvinger nedlasting. Andres filer gir 404, ikke 403.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/filer/[id]">) {
  const bruker = await hentBruker();
  if (!bruker) return new Response("Ikke innlogget", { status: 401 });

  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Ugyldig id", { status: 400 });
  const t = await krevVedlegg(bruker.id, id, "les");
  if (!t) return new Response("Ikke funnet", { status: 404 });
  const a = t.vedlegg;

  const url = new URL(req.url);
  const thumb = url.searchParams.has("thumb") && a.thumbFilsti;
  // Eldre HEIC-opplastinger ligger urørt på disk. Gjør dem om til JPEG ved visning, så de også vises på Windows.
  if (a.type === "bilde" && erHeic(a.mime) && !url.searchParams.has("last")) {
    try {
      const jpeg = await heicTilJpeg(await readFile(absoluttSti(a.filsti)));
      const ut = url.searchParams.has("thumb") ? await sharp(jpeg).rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer() : jpeg;
      return new Response(new Uint8Array(ut), {
        headers: {
          "Content-Type": url.searchParams.has("thumb") ? "image/webp" : "image/jpeg",
          "Cache-Control": "private, max-age=86400, immutable",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
    } catch (e) {
      console.warn(`HEIC-konvertering feilet for vedlegg ${a.id}:`, (e as Error).message);
    }
  }
  const sti = thumb ? a.thumbFilsti! : a.filsti;
  const storrelse = await filFinnes(sti);
  if (storrelse == null) return new Response("Filen mangler på disk", { status: 404 });

  const disposisjon = url.searchParams.has("last") ? "attachment" : "inline";
  // Nedlasting får visningsnavnet, med filens egen endelse
  const vist = dokumentNavn({ ...a, regnr: t.bil.regnr });
  const endelse = a.filsti.slice(a.filsti.lastIndexOf("."));
  const navn = encodeURIComponent(vist === a.originalnavn ? vist : `${vist}${endelse}`);
  const stream = Readable.toWeb(createReadStream(absoluttSti(sti))) as ReadableStream;
  return new Response(stream, {
    headers: {
      "Content-Type": thumb ? "image/webp" : a.mime,
      "Content-Length": String(storrelse),
      "Content-Disposition": `${disposisjon}; filename*=UTF-8''${navn}`,
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      // Bilder trenger ingenting. PDF får ingen CSP, ellers nekter Chrome å vise dem inline.
      ...(a.type === "bilde" ? { "Content-Security-Policy": "default-src 'none'; sandbox" } : {}),
    },
  });
}
