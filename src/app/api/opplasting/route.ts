import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { entry, forsikringsavtale, vehicle } from "@/db/schema";
import { hentBruker } from "@/lib/auth";
import { LENKE_MAKS_FILER, hentOpplastingslenke, registrerBruktLenke, sjekkDokumentKm, sjekkDokumenttype, sjekkMeta, synkDokumentKm, type DokumentMeta } from "@/lib/dokumenter";
import { krevBil } from "@/lib/tilgang";
import { Valideringsfeil } from "@/lib/skjema";
import { OpplastingsFeil, lagreFiler, validerFiler } from "@/lib/uploads";

/**
 * Filopplasting via vanlig route handler (multipart), ikke server action.
 * Cloudflare sin WAF blokkerer server action-forespørsler (Next-Action-header) med binærdata som
 * ligner angrepsmønstre, noe vanlige JPEG-bilder ofte gjør. Denne ruten går fint gjennom.
 *
 * Tilgang: innlogget bruker med skrivetilgang til bilen, ELLER en gyldig opplastingslenke (token).
 * Felt: vehicle_id, entry_id (valgfri), avtale_id (valgfri forsikringsavtale, bare innlogget), formaal ("vedlegg" | "hovedbilde"), dokumenttype (valgfri),
 *       tittel, dokument_dato, km, leverandor (valgfrie, bare innlogget), token (valgfri), fil (én eller flere)
 */
export async function POST(req: Request) {
  // Cookie er SameSite=Lax, men sjekk Origin i tillegg
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) {
    return Response.json({ ok: false, feil: "Ugyldig opprinnelse." }, { status: 403 });
  }

  let f: FormData;
  try {
    f = await req.formData();
  } catch {
    return Response.json({ ok: false, feil: "Kunne ikke lese opplastingen." }, { status: 400 });
  }

  try {
    let vehicleId: number;
    let entryId: number | null;
    let dokumenttype = sjekkDokumenttype(f.get("dokumenttype"));
    let lenkeId: number | null = null;
    let meta: (DokumentMeta & { forsikringsavtaleId?: number }) | undefined;

    const token = f.get("token");
    if (typeof token === "string" && token) {
      // Opplastingslenke: bil og oppføring bestemmes av lenken, ikke av skjemaet
      const l = await hentOpplastingslenke(token);
      if (!l) return Response.json({ ok: false, feil: "Lenken er ugyldig eller utløpt." }, { status: 401 });
      if (l.lenke.antallFiler >= LENKE_MAKS_FILER) throw new Valideringsfeil(`Lenken er brukt til maks ${LENKE_MAKS_FILER} filer.`);
      vehicleId = l.lenke.vehicleId;
      entryId = l.lenke.entryId;
      dokumenttype = dokumenttype ?? l.lenke.dokumenttype;
      lenkeId = l.lenke.id;
    } else {
      const bruker = await hentBruker();
      if (!bruker) return Response.json({ ok: false, feil: "Du er ikke logget inn." }, { status: 401 });
      vehicleId = Number(f.get("vehicle_id"));
      if (!Number.isInteger(vehicleId) || vehicleId <= 0) throw new Valideringsfeil("Ukjent bil.");
      await krevBil(bruker.id, vehicleId, "skriv");
      const raw = f.get("entry_id");
      entryId = raw ? Number(raw) : null;
      if (entryId != null) {
        const [e] = await db.select({ id: entry.id }).from(entry).where(and(eq(entry.id, entryId), eq(entry.vehicleId, vehicleId)));
        if (!e) throw new Valideringsfeil("Fant ikke oppføringen.");
      }
      // Valideres før noe lagres på disk
      meta = sjekkMeta({ tittel: f.get("tittel"), dokumentDato: f.get("dokument_dato"), km: f.get("km"), leverandor: f.get("leverandor") });
      const avtaleId = f.get("avtale_id");
      if (avtaleId) {
        const [a] = await db
          .select()
          .from(forsikringsavtale)
          .where(and(eq(forsikringsavtale.id, Number(avtaleId) || 0), eq(forsikringsavtale.vehicleId, vehicleId)));
        if (!a) throw new Valideringsfeil("Fant ikke forsikringsavtalen.");
        dokumenttype = dokumenttype ?? "forsikring";
        // Dokumentet arver selskap og startdato fra avtalen når det ikke er oppgitt. Kan rettes på dokumentet etterpå.
        meta = { ...meta, forsikringsavtaleId: a.id, leverandor: meta.leverandor ?? a.selskap, dokumentDato: meta.dokumentDato ?? a.fraDato };
      }
      await sjekkDokumentKm(vehicleId, meta);
    }

    const formaal = f.get("formaal") === "hovedbilde" ? "hovedbilde" : "vedlegg";
    const filer = await validerFiler(f.getAll("fil"));
    if (filer.length === 0) throw new Valideringsfeil("Velg minst én fil.");
    if (formaal === "hovedbilde" && filer[0]!.ft.type !== "bilde") {
      throw new Valideringsfeil("Hovedbildet må være et bilde (JPEG, PNG, WebP eller HEIC), ikke PDF.");
    }

    const lagret = await lagreFiler(formaal === "hovedbilde" ? filer.slice(0, 1) : filer, vehicleId, entryId, dokumenttype, meta);
    for (const a of lagret) await synkDokumentKm(a);
    if (lenkeId) await registrerBruktLenke(lenkeId, lagret.length);
    const forsteBilde = lagret.find((a) => a.type === "bilde");
    if (formaal === "hovedbilde" && forsteBilde) {
      await db.update(vehicle).set({ hovedbildeId: forsteBilde.id }).where(eq(vehicle.id, vehicleId));
    } else if (forsteBilde && entryId == null && !dokumenttype) {
      // Første bilde i galleriet blir hovedbilde hvis bilen ikke har et
      await db.update(vehicle).set({ hovedbildeId: forsteBilde.id }).where(and(eq(vehicle.id, vehicleId), isNull(vehicle.hovedbildeId)));
    }

    revalidatePath(`/biler/${vehicleId}`);
    revalidatePath("/");
    if (entryId) revalidatePath(`/oppforing/${entryId}/rediger`);
    const uten = lagret.filter((a) => a.type === "bilde" && !a.thumbFilsti).length;
    return Response.json({
      ok: true,
      antall: lagret.length,
      vedlegg: lagret.map((a) => ({ id: a.id, type: a.type, navn: a.originalnavn })),
      melding:
        (formaal === "hovedbilde" ? "Hovedbilde oppdatert." : lagret.length === 1 ? "Lastet opp 1 fil." : `Lastet opp ${lagret.length} filer.`) +
        (uten ? " Det kunne ikke lages miniatyr av et bilde (f.eks. HEIC); prøv JPEG." : ""),
    });
  } catch (e) {
    if (e instanceof Valideringsfeil || e instanceof OpplastingsFeil) {
      return Response.json({ ok: false, feil: e.message }, { status: 400 });
    }
    console.error("Opplasting feilet:", e);
    return Response.json({ ok: false, feil: "Opplastingen feilet. Prøv igjen." }, { status: 500 });
  }
}
