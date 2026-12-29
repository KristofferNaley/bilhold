import "server-only";
import { mkdir, writeFile, unlink, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { db } from "@/db";
import { attachment, type Attachment, type Dokumenttype } from "@/db/schema";
import { normaliserBilde } from "./bilde";
import { MAKS_FILSTORRELSE, gjenkjennFiltype, type Filtype } from "./filtype";

// Kjøretidssti utenfor prosjektet; turbopackIgnore hindrer at bundleren sporer hele prosjektet
export const UPLOAD_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "./data/uploads");

/** Absolutt sti for en lagret relativ filsti. Kaster hvis stien prøver å gå ut av UPLOAD_DIR. */
export function absoluttSti(relativ: string): string {
  const p = path.resolve(UPLOAD_DIR, relativ);
  if (!p.startsWith(UPLOAD_DIR + path.sep)) throw new Error("Ugyldig filsti");
  return p;
}

export class OpplastingsFeil extends Error {}

export interface ValidertFil {
  navn: string;
  buf: Buffer;
  ft: Filtype;
}

/** Sjekker størrelse og innhold. Kaster OpplastingsFeil med norsk melding. */
export async function validerFil(fil: File): Promise<ValidertFil> {
  if (fil.size === 0) throw new OpplastingsFeil(`«${fil.name}» er tom.`);
  if (fil.size > MAKS_FILSTORRELSE) throw new OpplastingsFeil(`«${fil.name}» er større enn 15 MB.`);
  const buf = Buffer.from(await fil.arrayBuffer());
  const ft = gjenkjennFiltype(buf);
  if (!ft) throw new OpplastingsFeil(`«${fil.name}» er ikke et bilde (JPEG, PNG, WebP, HEIC) eller en PDF.`);
  try {
    return await normaliserBilde(fil.name, buf, ft);
  } catch (e) {
    console.warn(`Kunne ikke gjøre om «${fil.name}» til JPEG:`, (e as Error).message);
    throw new OpplastingsFeil(`Kunne ikke lese «${fil.name}». Prøv å eksportere bildet som JPEG.`);
  }
}

/** Validerer alle filer fra et skjemafelt før noe lagres. Tomme filfelt hoppes over. */
export async function validerFiler(filer: FormDataEntryValue[]): Promise<ValidertFil[]> {
  const res: ValidertFil[] = [];
  for (const f of filer) if (f instanceof File && f.size > 0) res.push(await validerFil(f));
  return res;
}

/** Lagrer en validert fil på disk under <vehicle_id>/ og lager miniatyrbilde. Returnerer ny attachment-rad. */
export async function lagreFil(
  { navn, buf, ft }: ValidertFil,
  vehicleId: number,
  entryId: number | null,
  dokumenttype: Dokumenttype | null = null,
  meta: Partial<Pick<Attachment, "tittel" | "dokumentDato" | "km" | "leverandor" | "forsikringsavtaleId">> = {},
): Promise<Attachment> {

  const mappe = String(vehicleId);
  await mkdir(path.join(UPLOAD_DIR, mappe), { recursive: true });
  const id = randomUUID();
  const filsti = `${mappe}/${id}.${ft.ext}`;
  await writeFile(absoluttSti(filsti), buf, { mode: 0o640 });

  let thumbFilsti: string | null = null;
  if (ft.type === "bilde") {
    try {
      const t = `${mappe}/${id}_thumb.webp`;
      await sharp(buf, { failOn: "none" })
        .rotate() // respekter EXIF-orientering fra mobilkamera
        .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78 })
        .toFile(absoluttSti(t));
      thumbFilsti = t;
    } catch (e) {
      // F.eks. HEIC som sharp ikke kan dekode. Originalen lagres likevel.
      console.warn(`Kunne ikke lage miniatyrbilde for ${filsti}:`, (e as Error).message);
    }
  }

  const [rad] = await db
    .insert(attachment)
    .values({
      vehicleId,
      entryId,
      filsti,
      thumbFilsti,
      type: ft.type,
      mime: ft.mime,
      storrelse: buf.length,
      originalnavn: navn.slice(0, 255) || `fil.${ft.ext}`,
      dokumenttype,
      ...meta,
    })
    .returning();
  return rad!;
}

export async function lagreFiler(
  filer: ValidertFil[],
  vehicleId: number,
  entryId: number | null,
  dokumenttype: Dokumenttype | null = null,
  meta: Parameters<typeof lagreFil>[4] = {},
) {
  const res: Attachment[] = [];
  for (const f of filer) res.push(await lagreFil(f, vehicleId, entryId, dokumenttype, meta));
  return res;
}

export async function slettFilerFraDisk(a: Pick<Attachment, "filsti" | "thumbFilsti">): Promise<void> {
  for (const p of [a.filsti, a.thumbFilsti]) {
    if (!p) continue;
    try {
      await unlink(absoluttSti(p));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
}

export async function filFinnes(relativ: string): Promise<number | null> {
  try {
    return (await stat(absoluttSti(relativ))).size;
  } catch {
    return null;
  }
}
