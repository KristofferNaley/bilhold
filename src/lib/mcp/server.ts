import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { attachment, entry, KATEGORIER, DATO_PRESISJONER, DOKUMENTTYPER, type Entry, type Forsikringsavtale, type Vehicle } from "@/db/schema";
import { hentBil, hentBilpark, hentTidslinje, naavaerende } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { forsikringsgrense } from "@/lib/calc/kmPerAar";
import { avtalerMedKm, gjeldendeAvtale, type AvtaleMedKm } from "@/lib/calc/avtaler";
import { endreGjeldendeAvtale, lagreAvtaleMedKostnad, type AvtaleInput } from "@/lib/forsikring-tjenester";
import { GAMLE_KATEGORIER } from "@/lib/kategorier";
import { DOKUMENTTYPE_NAVN, KATEGORI_NAVN, datoMedPresisjon, paaminnelseNavn } from "@/lib/format";
import { slaaOppRegnr } from "@/lib/svv/client";
import { loggHendelse } from "@/lib/logg";
import { feilmelding } from "@/lib/svv/errors";
import { naboRegnr } from "@/lib/svv/extract";
import { sha256 } from "@/lib/oauth-krypto";
import { lagOpplastingslenke, lesDokument, settDokumenttype, oppdaterDokument, sjekkMeta } from "@/lib/dokumenter";
import { dokumentNavn } from "../dokumentnavn";
import { krevVedlegg } from "../tilgang";
import { krevBil } from "@/lib/tilgang";
import * as t from "@/lib/tjenester";
import * as okonomi from "@/lib/okonomi-tjenester";
import { hentForside } from "@/lib/data-forside";
import { appUser } from "@/db/schema";
import { BETALINGSFREKVENSER, LADESTEDER, REPARASJONSTYPER } from "@/lib/kategorier";

const kr = (ore: number | null | undefined) => (ore == null ? null : Math.round(ore) / 100);
const tilOre = (k: number) => Math.round(k * 100);
const krPerKm = (orePerKm: number | null) => (orePerKm == null ? null : Math.round(orePerKm) / 100);

function ok(data: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function feil(melding: string): CallToolResult {
  return { content: [{ type: "text", text: melding }], isError: true };
}

/** Kjører et verktøy og gjør Valideringsfeil om til en feilmelding Claude kan vise brukeren. */
async function kjor(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof t.Valideringsfeil) return feil(e.message);
    console.error("MCP-verktøy feilet:", e);
    return feil("Uventet feil i Bilhold. Prøv igjen.");
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const bilId = z.number().int().positive().optional().describe("Bilens car_id fra list_cars. Utelat for nåværende bil.");
const dato = z.string().regex(ISO).optional().describe("Dato ÅÅÅÅ-MM-DD. Utelat for i dag (norsk tid).");
const datoEllerDel = z
  .string()
  .regex(/^\d{4}(-\d{2}(-\d{2})?)?$/)
  .describe("Dato ÅÅÅÅ-MM-DD, eller ÅÅÅÅ-MM / ÅÅÅÅ når bare måned/år er kjent");
const presisjon = z
  .enum(DATO_PRESISJONER)
  .describe("Hvor sikker datoen er: dag (eksakt), maaned, aar, eierperiode (ukjent tidspunkt i eierperioden – dato kan utelates)");
const kildeFelt = z.string().max(100).describe("Kilde for tallet, f.eks. faktura, kvittering, regneark, kontrollseddel, kontrakt, anslag");
const krBelop = z.number().min(0).max(20_000_000);
const kmFelt = z.number().int().min(0).max(3_000_000);

const KATEGORI_ZOD = z.enum(KATEGORIER, {
  error: (iss) => (typeof iss.input === "string" ? GAMLE_KATEGORIER[iss.input] : undefined),
});

const reparasjonstype = z
  .enum(REPARASJONSTYPER)
  .describe("Hva reparasjonen gjaldt. Bare for category «reparasjon»: bremser, batteri_12v, elektronikk (sensorer, radar, skjerm), karosseri (lakk, bulk, rute) eller annet. Utelat når det ikke går fram.");

const LES = { readOnlyHint: true, openWorldHint: false } as const;
const SKRIV = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const ENDRE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;

export const INSTRUKSJONER = `Bilhold er brukerens loggbok og økonomioversikt for egne biler (Norge). Claude ser bare den innloggede brukerens biler.
- Beløp oppgis og vises i kroner (NOK), inkl. mva. Datoer er ÅÅÅÅ-MM-DD.
- Utelates car_id, brukes nåværende bil (aktiv bil med nyest kjøpsdato).
- Usikre tall skal merkes, ikke gjettes: bruk date_precision (maaned/aar/eierperiode) for utgifter uten eksakt dato, og *_estimated for anslåtte km. Mangler kjøpsdato/-pris/km, la feltene stå tomme – appen viser da "ikke beregnet".
- Kvittering/faktura: hent ut dato, totalbeløp, verksted og km hvis de står der; velg kategori; sett source. Spør hvis noe er uklart.
- Filer: Claude kan ikke laste opp filer selv. Gi brukeren upload_link fra add_entry eller create_upload_link; den virker fra mobilen uten innlogging i 24 timer. Opplastede dokumenter kan leses med read_document, og verdier derfra (km, dato, pris) bør bekreftes av brukeren før de lagres.
- Historikkimport: bruk import_entries med dry_run først, vis brukeren forhåndsvisningen, og lagre med confirm_token etter godkjenning.
- Regnr: sjekk mot svv_lookup. add_car stopper hvis SVV oppgir et annet merke/modell enn oppgitt.
- Salg: sell_car. Vraking: scrap_car (vrakpant som pris). get_car varsler hvis SVV melder vraket på en aktiv bil.
- Bompenger og parkering er to ulike kategorier (category: "bompenger" / "parkering"). Velg riktig; slå dem aldri sammen.
- Reparasjoner kan ha en type (repair_type: bremser, batteri_12v, elektronikk, karosseri, annet). Sett den når kvitteringen viser hva som ble gjort.
- Forsikring: bytte av selskap registreres med upsert_insurance, så den gamle avtalen blir stående i historikken. Avtalen føres selv som fast kostnad, med premie og trafikkforsikringsavgift samlet i ett beløp.
- Andre faste kostnader (garasjeleie, abonnement): upsert_recurring. Lading av elbil: add_charging (kWh, kr/kWh, sted). Bil du vurderer: add_candidate. «Hva må jeg gjøre?»: get_attention_list.
- Sletting (delete_entry) krever confirm: true og kan angres med restore_entry i 30 dager. Spør brukeren før sletting.
- "ikke beregnet" (null) betyr at grunnlaget mangler. Det er ikke 0.`;

function oppforingUt(e: Entry) {
  return {
    entry_id: e.id,
    dato: e.dato,
    dato_presisjon: e.datoPresisjon,
    vises_som: datoMedPresisjon(e.dato, e.datoPresisjon),
    kategori: e.kategori,
    kr: kr(e.belop),
    km: e.km,
    verksted: e.verksted,
    notat: e.notat,
    kilde: e.kilde,
    ...(e.kategori === "lading" ? { kwh: e.kwh, kr_per_kwh: e.orePerKwh == null ? null : Math.round(e.orePerKwh * 100) / 10000, ladested: e.ladested } : {}),
    ...(e.kategori === "reparasjon" ? { reparasjonstype: e.reparasjonstype } : {}),
    ...(e.gjentakendePostId != null ? { recurring_id: e.gjentakendePostId } : {}),
  };
}

/** Samme feltnavn som update_car og upsert_insurance bruker, så det som leses kan sendes rett tilbake. */
function avtaleUt({ avtale: a, status, start, slutt, kjort }: AvtaleMedKm<Forsikringsavtale>) {
  return {
    insurance_id: a.id,
    status,
    insurance_company: a.selskap,
    start_date: a.fraDato,
    end_date: a.tilDato,
    insurance_start_km: start?.km ?? null,
    start_km_anslag: start?.anslag ?? false,
    end_km: slutt?.km ?? null,
    end_km_anslag: slutt?.anslag ?? false,
    kjort_km: kjort,
    insurance_premium_kr_per_year: kr(a.premie),
    insurance_km_limit: a.kmGrense,
    insurance_deductible_kr: kr(a.egenandel),
    insurance_renewal_date: a.fornyelse,
    insurance_payment: a.betaling,
    traffic_insurance_tax_kr: kr(a.tfaBelop),
    traffic_insurance_tax_per: a.tfaFrekvens,
    traffic_insurance_tax_in_premium: a.tfaBelop == null ? null : a.tfaIPremien,
  };
}

/** Feltene i en avtale som er felles for update_car og upsert_insurance. */
const avtaleFelter = {
  insurance_company: z.string().max(100).nullable().optional(),
  insurance_premium_kr_per_year: krBelop.nullable().optional().describe("Årspremie i kroner"),
  insurance_km_limit: kmFelt.nullable().optional().describe("Kilometergrense per år i forsikringen"),
  insurance_start_km: kmFelt.nullable().optional().describe("Km-stand da avtalen startet. Utelat hvis ukjent; den leses da av avlesningene."),
  insurance_deductible_kr: krBelop.nullable().optional().describe("Egenandel i kroner"),
  insurance_renewal_date: z.string().regex(ISO).nullable().optional().describe("Neste fornyelse ÅÅÅÅ-MM-DD"),
  insurance_payment: z.enum(BETALINGSFREKVENSER).nullable().optional().describe("maanedlig, kvartalsvis eller aarlig"),
  traffic_insurance_tax_kr: krBelop.nullable().optional().describe("Trafikkforsikringsavgift i kroner, slik selskapet oppgir den. Krever traffic_insurance_tax_per."),
  traffic_insurance_tax_per: z.enum(BETALINGSFREKVENSER).nullable().optional().describe("Om avgiften er oppgitt maanedlig, kvartalsvis eller aarlig"),
  traffic_insurance_tax_in_premium: z.boolean().optional().describe("true (standard) hvis avgiften er en del av premien, false hvis den kommer i tillegg. Spør brukeren hvis det er uklart."),
};

function tilAvtale(a: {
  insurance_company?: string | null;
  insurance_premium_kr_per_year?: number | null;
  insurance_km_limit?: number | null;
  insurance_start_km?: number | null;
  insurance_deductible_kr?: number | null;
  insurance_renewal_date?: string | null;
  insurance_payment?: (typeof BETALINGSFREKVENSER)[number] | null;
  traffic_insurance_tax_kr?: number | null;
  traffic_insurance_tax_per?: (typeof BETALINGSFREKVENSER)[number] | null;
  traffic_insurance_tax_in_premium?: boolean;
}): AvtaleInput {
  const ore = (v: number | null | undefined) => (v == null ? v : tilOre(v));
  return {
    selskap: a.insurance_company,
    premie: ore(a.insurance_premium_kr_per_year),
    kmGrense: a.insurance_km_limit,
    startKm: a.insurance_start_km,
    egenandel: ore(a.insurance_deductible_kr),
    fornyelse: a.insurance_renewal_date,
    betaling: a.insurance_payment,
    tfaBelop: ore(a.traffic_insurance_tax_kr),
    tfaFrekvens: a.traffic_insurance_tax_per,
    tfaIPremien: a.traffic_insurance_tax_in_premium,
  };
}

function kontraktUt(b: Vehicle) {
  const k = {
    selger: b.selger,
    kjoper: b.kjoper,
    bruktimportert: b.bruktimportert,
    tilbehor: b.tilbehor,
    serviceavtale: b.serviceavtale,
    tidligere_skader: b.tidligereSkader,
  };
  return Object.values(k).some((v) => v != null) ? k : null;
}

/** Felles skjema for felter på en bil (add_car/update_car). */
const bilFelter = {
  make: z.string().max(100).optional(),
  model: z.string().max(100).optional(),
  year: z.number().int().min(1886).max(2100).nullable().optional().describe("Årsmodell"),
  fuel: z.string().max(50).nullable().optional(),
  purchase_date: z.string().regex(ISO).nullable().optional().describe("Kjøpsdato. Utelat hvis ukjent."),
  purchase_price_kr: krBelop.nullable().optional().describe("Kjøpspris uten omregistreringsavgift. Utelat hvis ukjent."),
  registration_transfer_fee_kr: krBelop.nullable().optional().describe("Omregistreringsavgift betalt ved kjøpet. Teller i totalkostnaden, ikke i verditapet. Ikke trekk den fra kjøpsprisen uten at brukeren har bekreftet at den var med."),
  registration_transfer_fee_logged_as_entry: z.boolean().optional().describe("true hvis avgiften også ligger som oppføring, så den ikke telles to ganger"),
  start_km: kmFelt.nullable().optional().describe("Km ved kjøp. Utelat hvis ukjent – ikke gjett."),
  start_km_estimated: z.boolean().optional().describe("true hvis start_km er et anslag"),
  note: z.string().max(2000).nullable().optional(),
  seller: z.string().max(200).nullable().optional().describe("Kjøpt fra (forhandler/privat)"),
  buyer: z.string().max(200).nullable().optional().describe("Solgt til"),
  imported_used: z.boolean().nullable().optional().describe("Bruktimportert"),
  accessories: z.string().max(1000).nullable().optional().describe("Tilbehør som fulgte med, f.eks. vinterhjul, ladekabler"),
  service_agreement: z.string().max(500).nullable().optional().describe("F.eks. Møller, 3 år / 45 000 km"),
  previous_damage: z.string().max(2000).nullable().optional().describe("Tidligere skader"),
};

interface BilArgs {
  make?: string;
  model?: string;
  year?: number | null;
  fuel?: string | null;
  purchase_date?: string | null;
  purchase_price_kr?: number | null;
  registration_transfer_fee_kr?: number | null;
  registration_transfer_fee_logged_as_entry?: boolean;
  start_km?: number | null;
  start_km_estimated?: boolean;
  note?: string | null;
  seller?: string | null;
  buyer?: string | null;
  imported_used?: boolean | null;
  accessories?: string | null;
  service_agreement?: string | null;
  previous_damage?: string | null;
}

function tilEndringBil(a: BilArgs): t.EndringBil {
  return {
    merke: a.make,
    modell: a.model,
    aarsmodell: a.year,
    drivstofftype: a.fuel,
    kjopsdato: a.purchase_date,
    kjopspris: a.purchase_price_kr === undefined ? undefined : a.purchase_price_kr === null ? null : tilOre(a.purchase_price_kr),
    omregistreringsavgift: a.registration_transfer_fee_kr === undefined ? undefined : a.registration_transfer_fee_kr === null ? null : tilOre(a.registration_transfer_fee_kr),
    omregistreringFortSomUtgift: a.registration_transfer_fee_logged_as_entry,
    startKm: a.start_km,
    startKmAnslag: a.start_km_estimated,
    notat: a.note,
    selger: a.seller,
    kjoper: a.buyer,
    bruktimportert: a.imported_used,
    tilbehor: a.accessories,
    serviceavtale: a.service_agreement,
    tidligereSkader: a.previous_damage,
  };
}

export function lagMcpServer(baseUrl: string, userId: number): McpServer {
  const server = new McpServer({ name: "bilhold", title: "Bilhold", version: "2.0.0" }, { instructions: INSTRUKSJONER });

  // Hvert verktøykall loggføres med navnet på verktøyet, aldri argumentene
  const registrer = server.registerTool.bind(server) as (navn: string, config: unknown, cb: (...a: unknown[]) => unknown) => unknown;
  server.registerTool = ((navn: string, config: unknown, cb: (...a: unknown[]) => Promise<CallToolResult>) =>
    registrer(navn, config, async (...a: unknown[]) => {
      let ok = false;
      try {
        const r = await cb(...a);
        ok = !r.isError;
        return r;
      } finally {
        await loggHendelse("mcp", navn, { brukerId: userId, ok });
      }
    })) as typeof server.registerTool;
  const lenke = (sti: string) => `${baseUrl}${sti}`;
  const opplastingslenke = async (vehicleId: number, entryId?: number, dokumenttype?: (typeof DOKUMENTTYPER)[number] | null) => {
    const l = await lagOpplastingslenke(userId, vehicleId, { entryId, dokumenttype });
    return { upload_link: lenke(`/last-opp/${l.token}`), upload_link_expires: l.utloper.toISOString() };
  };

  // ---------- Lesing ----------

  server.registerTool(
    "list_cars",
    {
      title: "List biler",
      description:
        "Alle biler i bilparken med id, regnr, status (aktiv/solgt), kjøp/salg, km nå, km per år og EU-frist (bare aktive). Start her for å finne car_id.",
      annotations: LES,
    },
    () =>
      kjor(async () => {
        const park = await hentBilpark(userId);
        const naa = naavaerende(park);
        return ok(
          park.map((b) => ({
            car_id: b.bil.id,
            regnr: b.bil.regnr,
            bil: `${b.bil.merke} ${b.bil.modell}`,
            aarsmodell: b.bil.aarsmodell,
            status: b.bil.salgsdato ? (b.bil.avslutning ?? "solgt") : "aktiv",
            naavaerende: b.bil.id === naa?.bil.id,
            kjopsdato: b.bil.kjopsdato,
            salgsdato: b.bil.salgsdato,
            km_naa: b.okonomi.naaKm,
            km_per_aar: b.kmEstimat?.kmPerAar ?? null,
            eu_frist: b.bil.salgsdato ? null : b.bil.euFrist,
            lenke: lenke(`/biler/${b.bil.id}`),
          })),
        );
      }),
  );

  server.registerTool(
    "get_car",
    {
      title: "Bilsammendrag",
      description:
        "Detaljer for én bil: kjøp/salg (med anslag-flagg), kontraktsdata, økonomi (verditap, drift, totalt, kr/km, kr/mnd, per kategori), kjørelengde per år med forsikringsforslag, gjeldende forsikringsavtale og historikk over alle avtaler (periode, km ved start og slutt), faste kostnader (med recurring_id for upsert_recurring), påminnelser (bare aktive biler), verdivurderinger, dokumenter og de siste oppføringene.",
      inputSchema: { car_id: bilId },
      annotations: LES,
    },
    ({ car_id }) =>
      kjor(async () => {
        const id = car_id ?? (await t.standardBil(userId)).id;
        const d = await hentBil(id, userId);
        if (!d) return feil(`Fant ingen bil med id ${id}.`);
        const o = d.okonomi;
        const aktiv = !d.bil.salgsdato;
        const avtaler = avtalerMedKm(d.avtaler, d.kmPunkter, iDag()).map(avtaleUt);
        const faste = await okonomi.poster(userId, d.bil.id);
        const f = d.kmEstimat ? forsikringsgrense(d.kmEstimat.kmPerAar) : null;
        return ok({
          car_id: d.bil.id,
          regnr: d.bil.regnr,
          bil: `${d.bil.merke} ${d.bil.modell}`,
          aarsmodell: d.bil.aarsmodell,
          drivstoff: d.bil.drivstofftype,
          status: aktiv ? "aktiv" : "solgt",
          kjopt: { dato: d.bil.kjopsdato, pris_kr: kr(d.bil.kjopspris), omregistreringsavgift_kr: kr(d.bil.omregistreringsavgift), omregistreringsavgift_fort_som_utgift: d.bil.omregistreringFortSomUtgift, km: d.bil.startKm, km_anslag: d.bil.startKmAnslag },
          solgt: d.bil.salgsdato
            ? {
                avslutning: d.bil.avslutning ?? "solgt",
                dato: d.bil.salgsdato,
                [d.bil.avslutning === "vraket" ? "vrakpant_kr" : "pris_kr"]: kr(d.bil.salgspris),
                km: d.bil.sluttKm,
                km_anslag: d.bil.sluttKmAnslag,
              }
            : null,
          svv_status: d.bil.svvStatus,
          ...(aktiv && d.bil.svvStatus?.toLowerCase() === "vraket"
            ? { advarsel: `Statens vegvesen oppgir at kjøretøyet er vraket${d.bil.svvAvregistrert ? ` (${d.bil.svvAvregistrert})` : ""}, men bilen er aktiv her. Registrer med scrap_car hvis det stemmer.` }
            : {}),
          kontrakt: kontraktUt(d.bil),
          forsikring: avtaler.find((x) => x.status === "gjeldende") ?? null,
          forsikringsavtaler: avtaler,
          faste_kostnader: faste.map((p) => ({
            recurring_id: p.id,
            category: p.kategori,
            description: p.beskrivelse,
            amount_kr: kr(p.belop),
            frequency: p.frekvens,
            start_date: p.startDato,
            end_date: p.sluttDato,
            active: p.aktiv,
          })),
          km_naa: o.naaKm,
          kjort_km: o.kjortKm,
          kjort_km_anslag: o.kjortKmAnslag,
          eierperiode_mnd: o.eierperiodeMnd,
          kjorelengde: d.kmEstimat
            ? {
                km_per_aar: d.kmEstimat.kmPerAar,
                grunnlag: d.kmEstimat.grunnlag === "siste_12_mnd" ? "siste 12 måneder" : "hele perioden",
                fra: d.kmEstimat.fraDato,
                til: d.kmEstimat.tilDato,
                snitt_hele_eierperioden: d.kmEstimatHele?.kmPerAar ?? null,
                ...(aktiv ? { forsikring_minste_grense: f?.grense ?? null, forsikring_naer_grensen: f?.naerGrensen ?? false } : {}),
              }
            : "ikke beregnet – for få sikre km-avlesninger",
          okonomi: {
            estimat: o.erEstimat,
            verditap_kr: kr(o.verditap),
            drift_kr: kr(o.driftskostnad),
            totalt_kr: kr(o.totalkostnad),
            kr_per_km_totalt: krPerKm(o.orePerKmTotalt),
            kr_per_km_drift: krPerKm(o.orePerKmDrift),
            kr_per_mnd_totalt: kr(o.orePerMndTotalt),
            kr_per_mnd_drift: kr(o.orePerMndDrift),
            kostnad_i_aar_kr: kr(d.kostnadIAar),
            per_kategori: o.fordeling.map((x) => ({ kategori: x.kategori, navn: KATEGORI_NAVN[x.kategori], kr: kr(x.belop), antall: x.antall })),
          },
          paaminnelser: aktiv
            ? d.forfall.map((p) => ({
                reminder_id: p.paaminnelse?.id ?? null,
                type: paaminnelseNavn(p.type),
                status: p.forfall.status,
                neste_dato: p.forfall.nesteDato,
                dager_igjen: p.forfall.gjenstaarDager,
                neste_km: p.forfall.nesteKm,
                km_igjen: p.forfall.gjenstaarKm,
                kilde: p.paaminnelse ? "påminnelse" : "EU-frist fra Statens vegvesen",
              }))
            : "skjult – bilen er solgt",
          eu_frist: aktiv ? d.bil.euFrist : null,
          verdivurderinger: d.vurderinger.map((v) => ({ dato: v.dato, verdi_kr: kr(v.estimertVerdi), kilde: v.kilde })),
          dokumenter: d.vedlegg.map((a) => ({
            document_id: a.id,
            navn: a.originalnavn,
            type: a.dokumenttype ? DOKUMENTTYPE_NAVN[a.dokumenttype] : a.type === "pdf" ? "PDF" : "bilde",
            entry_id: a.entryId,
          })),
          antall_oppforinger: d.entries.length,
          siste_oppforinger: d.entries.slice(0, 10).map(oppforingUt),
          lenke: lenke(`/biler/${d.bil.id}`),
        });
      }),
  );

  server.registerTool(
    "list_entries",
    {
      title: "Søk i loggboken",
      description: "Oppføringer i loggboken for én bil, nyeste først. Kan filtreres på kategori og datoperiode. Lading har i tillegg kwh, kr_per_kwh og ladested, og reparasjoner har reparasjonstype.",
      inputSchema: {
        car_id: bilId,
        category: KATEGORI_ZOD.optional().describe("Bare denne kategorien"),
        repair_type: reparasjonstype.optional().describe("Bare reparasjoner av denne typen"),
        from: z.string().regex(ISO).optional().describe("Fra og med dato"),
        to: z.string().regex(ISO).optional().describe("Til og med dato"),
        limit: z.number().int().min(1).max(500).default(100),
      },
      annotations: LES,
    },
    ({ car_id, category, repair_type, from, to, limit }) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, car_id, "les");
        const filter = [eq(entry.vehicleId, bil.id)];
        if (category) filter.push(eq(entry.kategori, category));
        if (repair_type) filter.push(eq(entry.kategori, "reparasjon"), eq(entry.reparasjonstype, repair_type));
        if (from) filter.push(gte(entry.dato, from));
        if (to) filter.push(lte(entry.dato, to));
        const rader = await db.select().from(entry).where(and(...filter)).orderBy(desc(entry.dato), desc(entry.id)).limit(limit);
        return ok({
          car_id: bil.id,
          bil: `${bil.merke} ${bil.modell}`,
          antall: rader.length,
          sum_kr: kr(rader.reduce((s, e) => s + e.belop, 0)),
          oppforinger: rader.map(oppforingUt),
        });
      }),
  );

  server.registerTool(
    "compare_cars",
    {
      title: "Sammenlign biler",
      description: "Sammenligning av alle biler: kjøpspris, verditap, drift, totalt, kr/km og km per år. Aktive biler er estimat.",
      annotations: LES,
    },
    () =>
      kjor(async () => {
        const park = await hentBilpark(userId);
        return ok(
          park.map(({ bil, okonomi: o, kmEstimat }) => ({
            car_id: bil.id,
            bil: `${bil.merke} ${bil.modell} (${bil.regnr})`,
            periode: `${bil.kjopsdato ?? "ukjent"} – ${bil.salgsdato ?? "nå"}`,
            estimat: o.erEstimat,
            kjort_km: o.kjortKm,
            kjort_km_anslag: o.kjortKmAnslag,
            km_per_aar: kmEstimat?.kmPerAar ?? null,
            kjopt_kr: kr(bil.kjopspris),
            omregistreringsavgift_kr: kr(bil.omregistreringsavgift),
            verditap_kr: kr(o.verditap),
            drift_kr: kr(o.driftskostnad),
            totalt_kr: kr(o.totalkostnad),
            kr_per_km_totalt: krPerKm(o.orePerKmTotalt),
            kr_per_km_drift: krPerKm(o.orePerKmDrift),
          })),
        );
      }),
  );

  server.registerTool(
    "get_timeline",
    {
      title: "Tidslinje og kostnad per år",
      description:
        "Alle eierskap på en tidslinje og total bilkostnad per kalenderår: drift (utgifter) + verditap fordelt jevnt over eierperioden + omregistreringsavgift i kjøpsåret. Utgifter med usikker dato er merket som anslått.",
      annotations: LES,
    },
    () =>
      kjor(async () => {
        const { park, perAar } = await hentTidslinje(userId);
        const navn = new Map(park.map((b) => [b.bil.id, `${b.bil.merke} ${b.bil.modell}`]));
        return ok({
          eierskap: park
            .map((b) => ({ car_id: b.bil.id, bil: navn.get(b.bil.id), fra: b.bil.kjopsdato, til: b.bil.salgsdato ?? "nå" }))
            .sort((a, b) => String(a.fra).localeCompare(String(b.fra))),
          per_aar: perAar.aar.map((r) => ({
            aar: r.aar,
            totalt_kr: kr(r.totalt),
            drift_kr: kr(r.drift),
            herav_anslatt_dato_kr: kr(r.driftAnslatt),
            verditap_fordelt_kr: kr(r.verditap),
            verditap_er_estimat: r.verditapEstimat,
            omregistreringsavgift_kr: kr(r.avgift),
            per_bil: Object.entries(r.perBil).map(([id, v]) => ({ bil: navn.get(Number(id)), drift_kr: kr(v.drift), verditap_kr: kr(v.verditap), omregistreringsavgift_kr: kr(v.avgift) })),
          })),
          ufordelt_kr: kr(perAar.ufordelt),
        });
      }),
  );

  server.registerTool(
    "svv_lookup",
    {
      title: "Slå opp i Statens vegvesen",
      description:
        "Tekniske kjøretøyopplysninger fra Statens vegvesen: merke, modell, første registrering, drivstoff og EU-frist. Gir ikke eier eller km-stand. Uten treff foreslås regnr der to tall er byttet om.",
      inputSchema: { regnr: z.string().min(2).max(10).describe("Registreringsnummer, f.eks. EB12345") },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ regnr }) =>
      kjor(async () => {
        const r = await slaaOppRegnr(regnr);
        if (r.ok) return ok({ ...r.uttrekk, regnr: r.regnr, merknad: "aarsmodell er året for første registrering; SVV oppgir ikke årsmodell." });
        if (r.feil.kode !== "ukjent_regnr") return feil(feilmelding(r.feil));
        const forslag: string[] = [];
        for (const n of naboRegnr(regnr)) {
          const x = await slaaOppRegnr(n);
          if (x.ok) forslag.push(`${n} (${[x.uttrekk.merke, x.uttrekk.modell, x.uttrekk.aarsmodell].filter(Boolean).join(" ")})`);
        }
        return feil(feilmelding(r.feil) + (forslag.length ? ` Mente du: ${forslag.join(", ")}?` : ""));
      }),
  );

  server.registerTool(
    "list_documents",
    {
      title: "Dokumenter og vedlegg",
      description:
        "Alle opplastede dokumenter, bilder og vedlegg på en bil, med type (kjøpekontrakt, kontrollseddel, faktura …) og hvilken oppføring eller forsikringsavtale de hører til.",
      inputSchema: { car_id: bilId },
      annotations: LES,
    },
    ({ car_id }) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, car_id, "les");
        const rader = await db.select().from(attachment).where(eq(attachment.vehicleId, bil.id)).orderBy(desc(attachment.opprettet));
        return ok(
          rader.map((a) => ({
            document_id: a.id,
            navn: dokumentNavn({ ...a, regnr: bil.regnr }),
            filnavn: a.originalnavn,
            filtype: a.type,
            dokumenttype: a.dokumenttype,
            dato: a.dokumentDato,
            km: a.km,
            leverandor: a.leverandor,
            entry_id: a.entryId,
            insurance_id: a.forsikringsavtaleId,
            lastet_opp: a.opprettet.toISOString().slice(0, 10),
            er_hovedbilde: bil.hovedbildeId === a.id,
          })),
        );
      }),
  );

  server.registerTool(
    "read_document",
    {
      title: "Les dokument",
      description:
        "Leser innholdet i et opplastet dokument: bilder returneres som bilde, PDF som tekst. Bruk til å hente ut km, dato og pris fra kontrakter, kontrollsedler og fakturaer – og be brukeren bekrefte før du lagrer verdiene.",
      inputSchema: { document_id: z.number().int().positive() },
      annotations: LES,
    },
    ({ document_id }) =>
      kjor(async () => {
        const { meta, innhold } = await lesDokument(userId, document_id);
        const hode = `${meta.originalnavn}${meta.dokumenttype ? ` (${DOKUMENTTYPE_NAVN[meta.dokumenttype]})` : ""}, car_id ${meta.vehicleId}${meta.entryId ? `, entry_id ${meta.entryId}` : ""}`;
        if (innhold.type === "bilde") {
          return { content: [{ type: "text", text: hode }, { type: "image", data: innhold.base64, mimeType: innhold.mime }] };
        }
        if (innhold.type === "tekst") return { content: [{ type: "text", text: `${hode}, ${innhold.sider} side(r):\n\n${innhold.tekst}` }] };
        return feil(`${hode}: ${innhold.melding}`);
      }),
  );

  // ---------- Innlegging ----------

  server.registerTool(
    "add_entry",
    {
      title: "Ny oppføring",
      description:
        "Legger inn en utgift i loggboken. Med km oppdateres km-standen. Påminnelser for kategorien (service, EU-kontroll, dekkskift/-rotasjon) markeres som utført når datoen er eksakt. Usikker dato: sett date_precision. Stopper ved identisk oppføring (bruk allow_duplicate). Svaret inneholder upload_link for kvitteringen.",
      inputSchema: {
        car_id: bilId,
        date: datoEllerDel.optional().describe("Dato (ÅÅÅÅ-MM-DD, ÅÅÅÅ-MM eller ÅÅÅÅ). Utelat for i dag, eller for date_precision=eierperiode."),
        date_precision: presisjon.default("dag"),
        category: KATEGORI_ZOD,
        repair_type: reparasjonstype.optional(),
        amount_kr: krBelop.describe("Totalbeløp i kroner inkl. mva, f.eks. 4990.5"),
        km: kmFelt.optional().describe("Km-stand ved utført arbeid, hvis kjent"),
        workshop: z.string().max(200).optional().describe("Verksted eller butikk"),
        note: z.string().max(2000).optional(),
        source: kildeFelt.optional(),
        mark_reminders_done: z.boolean().default(true),
        allow_duplicate: z.boolean().default(false),
      },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const d = t.normaliserDato(a.date ?? (a.date_precision === "eierperiode" ? null : iDag()), a.date_precision, bil.kjopsdato);
        const belop = tilOre(a.amount_kr);
        if (!a.allow_duplicate) {
          const dup = await t.finnDuplikat({ vehicleId: bil.id, dato: d, kategori: a.category, belop });
          if (dup) {
            return feil(
              `Det finnes allerede en ${KATEGORI_NAVN[a.category].toLowerCase()}-oppføring på ${a.amount_kr} kr (${datoMedPresisjon(dup.dato, dup.datoPresisjon)}) for ${bil.merke} ${bil.modell} (entry_id ${dup.id}). Kall igjen med allow_duplicate: true hvis det er en ny utgift.`,
            );
          }
        }
        const r = await t.registrerOppforing({
          userId,
          vehicleId: bil.id,
          dato: d,
          datoPresisjon: a.date_precision,
          kategori: a.category,
          belop,
          km: a.km ?? null,
          verksted: a.workshop?.trim() || null,
          notat: a.note?.trim() || null,
          kilde: a.source ?? null,
          reparasjonstype: a.repair_type,
          markerUtfort: a.mark_reminders_done ? "auto" : undefined,
        });
        t.oppdaterSider(bil.id);
        return ok({
          lagret: true,
          ...oppforingUt(r.entry),
          bil: `${bil.merke} ${bil.modell}`,
          paaminnelser_markert_utfort: r.utfort.map(paaminnelseNavn),
          ...(await opplastingslenke(bil.id, r.entry.id, "kvittering")),
          rediger: lenke(`/oppforing/${r.entry.id}/rediger`),
        });
      }),
  );

  server.registerTool(
    "import_entries",
    {
      title: "Importer mange oppføringer",
      description:
        "Bulkimport av historikk (f.eks. fra regneark eller en mappe med kvitteringer) til én bil. Kall først med dry_run: true for å få forhåndsvisning med validering og duplikatsjekk. Vis den til brukeren, og kall så med dry_run: false og confirm_token fra forhåndsvisningen for å lagre alt. Rader merket som duplikat eller feil hoppes over.",
      inputSchema: {
        car_id: bilId,
        entries: z
          .array(
            z.object({
              date: datoEllerDel.optional(),
              date_precision: presisjon.default("dag"),
              category: KATEGORI_ZOD,
              repair_type: reparasjonstype.optional(),
              amount_kr: krBelop,
              km: kmFelt.optional(),
              workshop: z.string().max(200).optional(),
              note: z.string().max(2000).optional(),
              source: kildeFelt.optional(),
            }),
          )
          .min(1)
          .max(300),
        dry_run: z.boolean().default(true),
        confirm_token: z.string().optional().describe("Fra forhåndsvisningen; kreves når dry_run er false"),
      },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const sett = new Set<string>();
        const rader = [];
        for (const [i, e] of a.entries.entries()) {
          let status: "ny" | "duplikat" | "feil" = "ny";
          let melding: string | null = null;
          let d: string | null = null;
          try {
            d = t.normaliserDato(e.date ?? null, e.date_precision, bil.kjopsdato);
            if (e.km != null && bil.startKm != null && e.km < bil.startKm) throw new t.Valideringsfeil(`km ${e.km} er lavere enn km ved kjøp`);
            t.sjekkReparasjonstype(e.category, e.repair_type);
            const nokkel = `${d}|${e.category}|${tilOre(e.amount_kr)}`;
            if (sett.has(nokkel)) {
              status = "duplikat";
              melding = "lik en annen rad i importen";
            } else if (await t.finnDuplikat({ vehicleId: bil.id, dato: d, kategori: e.category, belop: tilOre(e.amount_kr) })) {
              status = "duplikat";
              melding = "finnes allerede i loggboken";
            }
            sett.add(nokkel);
          } catch (err) {
            if (!(err instanceof t.Valideringsfeil)) throw err;
            status = "feil";
            melding = err.message;
          }
          rader.push({ rad: i + 1, status, melding, dato: d, e });
        }
        const nye = rader.filter((r) => r.status === "ny");
        const token = sha256(JSON.stringify({ u: userId, b: bil.id, r: nye.map((r) => [r.dato, r.e]) })).slice(0, 16);
        const oppsummering = {
          bil: `${bil.merke} ${bil.modell} (${bil.regnr})`,
          nye: nye.length,
          duplikater: rader.filter((r) => r.status === "duplikat").length,
          feil: rader.filter((r) => r.status === "feil").length,
          sum_nye_kr: Math.round(nye.reduce((s, r) => s + r.e.amount_kr, 0) * 100) / 100,
        };
        if (a.dry_run) {
          return ok({
            forhandsvisning: true,
            ...oppsummering,
            rader: rader.map((r) => ({
              rad: r.rad,
              status: r.status,
              melding: r.melding,
              dato: r.dato ? datoMedPresisjon(r.dato, r.e.date_precision) : null,
              kategori: r.e.category,
              ...(r.e.repair_type ? { reparasjonstype: r.e.repair_type } : {}),
              kr: r.e.amount_kr,
              km: r.e.km ?? null,
              verksted: r.e.workshop ?? null,
            })),
            confirm_token: nye.length ? token : null,
            neste_steg: nye.length
              ? "Vis brukeren forhåndsvisningen. Ved godkjenning: kall igjen med de samme radene, dry_run: false og confirm_token."
              : "Ingenting å lagre.",
          });
        }
        if (!a.confirm_token || a.confirm_token !== token) {
          return feil("confirm_token mangler eller stemmer ikke med radene. Kjør dry_run på nytt med de samme radene og bruk token derfra.");
        }
        const lagret: number[] = [];
        for (const r of nye) {
          const x = await t.registrerOppforing({
            userId,
            vehicleId: bil.id,
            dato: r.dato!,
            datoPresisjon: r.e.date_precision,
            kategori: r.e.category,
            belop: tilOre(r.e.amount_kr),
            km: r.e.km ?? null,
            verksted: r.e.workshop?.trim() || null,
            notat: r.e.note?.trim() || null,
            kilde: r.e.source ?? null,
            reparasjonstype: r.e.repair_type,
          });
          lagret.push(x.entry.id);
        }
        t.oppdaterSider(bil.id);
        return ok({ lagret: lagret.length, entry_ids: lagret, ...oppsummering, lenke: lenke(`/biler/${bil.id}`) });
      }),
  );

  server.registerTool(
    "add_odometer",
    {
      title: "Registrer km-stand",
      description:
        "Registrerer en faktisk avlest km-stand (f.eks. fra dashbordet eller en kontrollseddel). Brukes til kjørte km og km per år. Ikke bruk for anslag.",
      inputSchema: { car_id: bilId, km: kmFelt, date: dato },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const r = await t.registrerKm(userId, bil.id, a.date ?? iDag(), a.km);
        t.oppdaterSider(bil.id);
        return ok({ lagret: true, bil: `${bil.merke} ${bil.modell}`, dato: r.dato, km: r.km });
      }),
  );

  server.registerTool(
    "add_valuation",
    {
      title: "Ny verdivurdering",
      description: "Legger inn estimert markedsverdi for en bil. Brukes til verditap og totalkostnad for biler du fortsatt eier.",
      inputSchema: { car_id: bilId, value_kr: krBelop, date: dato, source: z.string().max(200).optional().describe("F.eks. Finn.no eller bilhandler") },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const v = await t.registrerVerdivurdering(userId, bil.id, a.date ?? iDag(), tilOre(a.value_kr), a.source?.trim() || null);
        t.oppdaterSider(bil.id);
        return ok({
          lagret: true,
          bil: `${bil.merke} ${bil.modell}`,
          dato: v.dato,
          verdi_kr: a.value_kr,
          verditap_kr: bil.kjopspris == null ? null : kr(bil.kjopspris - v.estimertVerdi),
        });
      }),
  );

  server.registerTool(
    "add_reminder",
    {
      title: "Ny påminnelse",
      description:
        "Oppretter en påminnelse med intervall i km og/eller måneder (f.eks. service hver 15 000 km eller 12 mnd). Typen eu_kontroll bruker fristen fra Statens vegvesen og trenger ikke intervall.",
      inputSchema: {
        car_id: bilId,
        type: z.string().min(2).max(50).describe("service, dekkskift, dekkrotasjon, eu_kontroll, registerreim, bremsevaeske eller egen tekst"),
        interval_km: z.number().int().min(100).max(500_000).optional(),
        interval_months: z.number().int().min(1).max(240).optional(),
        last_done_date: z.string().regex(ISO).optional(),
        last_done_km: kmFelt.optional(),
      },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const r = await t.registrerPaaminnelse(userId, {
          vehicleId: bil.id,
          type: a.type,
          intervallKm: a.interval_km ?? null,
          intervallMnd: a.interval_months ?? null,
          sistUtfortDato: a.last_done_date ?? null,
          sistUtfortKm: a.last_done_km ?? null,
        });
        t.oppdaterSider(bil.id);
        return ok({ lagret: true, reminder_id: r?.id, bil: `${bil.merke} ${bil.modell}`, type: paaminnelseNavn(r?.type ?? a.type) });
      }),
  );

  server.registerTool(
    "add_car",
    {
      title: "Ny bil",
      description:
        "Legger til en bil. Med fetch_from_svv hentes merke, modell, årsmodell (første registrering), drivstoff og EU-frist fra Statens vegvesen. Kjøpsdato, kjøpspris og start_km er valgfrie – utelat dem heller enn å gjette (eller sett start_km_estimated). Stopper hvis SVV oppgir et annet merke/modell enn make/model (sjekk regnr; bekreft med confirm_mismatch). For solgte biler: bruk sell_car etterpå.",
      inputSchema: {
        regnr: z.string().min(2).max(10),
        ...bilFelter,
        fetch_from_svv: z.boolean().default(true),
        confirm_mismatch: z.boolean().default(false).describe("Lagre selv om SVV oppgir annet merke/modell"),
      },
      annotations: { ...SKRIV, openWorldHint: true },
    },
    (a) =>
      kjor(async () => {
        const r = await t.opprettBil(userId, {
          ...tilEndringBil(a),
          regnr: a.regnr,
          merke: a.make ?? null,
          modell: a.model ?? null,
          hentFraSvv: a.fetch_from_svv,
          godtaAvvik: a.confirm_mismatch,
        });
        t.oppdaterSider(r.bil.id);
        return ok({
          lagret: true,
          car_id: r.bil.id,
          regnr: r.bil.regnr,
          bil: `${r.bil.merke} ${r.bil.modell}`,
          aarsmodell: r.bil.aarsmodell,
          eu_frist: r.bil.euFrist,
          mangler: [!r.bil.kjopsdato && "kjøpsdato", r.bil.kjopspris == null && "kjøpspris", r.bil.startKm == null && "start_km"].filter(Boolean),
          svv: r.svvMelding ?? (a.fetch_from_svv ? "hentet" : "ikke brukt"),
          lenke: lenke(`/biler/${r.bil.id}`),
        });
      }),
  );

  // ---------- Endring og sletting ----------

  server.registerTool(
    "update_car",
    {
      title: "Endre bil",
      description:
        "Endrer eller etterfyller felter på en bil: regnr, merke/modell, kallenavn, gjeldende forsikringsavtale (premie, km-grense, egenandel, fornyelse, betaling; bytte av selskap gjøres med upsert_insurance), kjøpsopplysninger, anslag-flagg, salgsopplysninger og kontraktsdata (selger, kjøper, bruktimport, tilbehør, serviceavtale, tidligere skader). Felter som utelates beholdes; null tømmer feltet. For salg finnes også sell_car.",
      inputSchema: {
        car_id: z.number().int().positive(),
        regnr: z.string().min(2).max(10).optional(),
        ...bilFelter,
        sale_date: z.string().regex(ISO).nullable().optional().describe("Sluttdato (salg eller vraking). null gjør bilen aktiv igjen."),
        ended_as: z.enum(["solgt", "vraket"]).optional().describe("Hvordan eierskapet endte"),
        sale_price_kr: krBelop.nullable().optional(),
        end_km: kmFelt.nullable().optional().describe("Km ved salg"),
        end_km_estimated: z.boolean().optional(),
        nickname: z.string().max(60).nullable().optional().describe("Kallenavn som vises i stedet for merke/modell"),
        ...avtaleFelter,
      },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        await krevBil(userId, a.car_id, "skriv");
        const avtale = tilAvtale(a);
        const harAvtale = Object.values(avtale).some((v) => v !== undefined);
        if (harAvtale && a.insurance_company !== undefined) {
          const naa = gjeldendeAvtale((await hentBil(a.car_id, userId))!.avtaler, iDag());
          if (naa?.selskap && naa.selskap.toLowerCase() !== a.insurance_company?.trim().toLowerCase()) {
            return feil(`Gjeldende avtale er med ${naa.selskap}. Bruk upsert_insurance: uten insurance_id for å registrere byttet og beholde historikken, eller med insurance_id ${naa.id} for å rette navnet.`);
          }
        }
        const b = await t.endreBil(userId, a.car_id, {
          ...tilEndringBil(a),
          kallenavn: a.nickname,
          regnr: a.regnr,
          salgsdato: a.sale_date,
          avslutning: a.ended_as,
          salgspris: a.sale_price_kr === undefined ? undefined : a.sale_price_kr === null ? null : tilOre(a.sale_price_kr),
          sluttKm: a.end_km,
          sluttKmAnslag: a.end_km_estimated,
        });
        if (harAvtale) await endreGjeldendeAvtale(userId, b.id, avtale);
        t.oppdaterSider(b.id);
        return ok({ lagret: true, car_id: b.id, bil: `${b.merke} ${b.modell}`, kjopsdato: b.kjopsdato, salgsdato: b.salgsdato, lenke: lenke(`/biler/${b.id}`) });
      }),
  );

  server.registerTool(
    "sell_car",
    {
      title: "Registrer salg",
      description:
        "Registrerer at en bil er solgt: dato, salgspris og km ved salg. Gir riktig verditap, totalkostnad og kr/km. Fungerer også på biler som er lagt inn i etterkant. EU-frist og påminnelser skjules for solgte biler.",
      inputSchema: {
        car_id: z.number().int().positive(),
        date: z.string().regex(ISO).describe("Salgsdato"),
        price_kr: krBelop.optional().describe("Salgspris. Utelat hvis ukjent."),
        km: kmFelt.optional().describe("Km ved salg"),
        km_estimated: z.boolean().default(false).describe("true hvis km er et anslag"),
        buyer: z.string().max(200).optional(),
      },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        await krevBil(userId, a.car_id, "skriv");
        const b = await t.selgBil(userId, a.car_id, {
          dato: a.date,
          pris: a.price_kr == null ? null : tilOre(a.price_kr),
          km: a.km ?? null,
          kmAnslag: a.km_estimated,
        });
        if (a.buyer) await t.endreBil(userId, a.car_id, { kjoper: a.buyer });
        t.oppdaterSider(b.id);
        const d = await hentBil(b.id, userId);
        return ok({
          lagret: true,
          car_id: b.id,
          bil: `${b.merke} ${b.modell}`,
          solgt: { dato: b.salgsdato, pris_kr: kr(b.salgspris), km: b.sluttKm, km_anslag: b.sluttKmAnslag },
          verditap_kr: kr(d?.okonomi.verditap),
          totalt_kr: kr(d?.okonomi.totalkostnad),
          kr_per_km_totalt: krPerKm(d?.okonomi.orePerKmTotalt ?? null),
          eierperiode_mnd: d?.okonomi.eierperiodeMnd ?? null,
        });
      }),
  );

  server.registerTool(
    "scrap_car",
    {
      title: "Registrer vraking",
      description:
        "Registrerer at en bil er vraket (levert til godkjent vrakmottak). Eierskapet avsluttes på datoen; vrakpanten (vanligvis 3 000 kr) teller som «salgspris» i verditapet. Statens vegvesen oppgir status «Vraket» etter vraking – sjekk med svv_lookup.",
      inputSchema: {
        car_id: z.number().int().positive(),
        date: z.string().regex(ISO).describe("Vrakdato"),
        deposit_kr: krBelop.optional().describe("Mottatt vrakpant. Utelat hvis ukjent."),
        km: kmFelt.optional().describe("Km ved vraking"),
        km_estimated: z.boolean().default(false),
      },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        await krevBil(userId, a.car_id, "skriv");
        const b = await t.selgBil(userId, a.car_id, {
          dato: a.date,
          pris: a.deposit_kr == null ? null : tilOre(a.deposit_kr),
          km: a.km ?? null,
          kmAnslag: a.km_estimated,
          avslutning: "vraket",
        });
        t.oppdaterSider(b.id);
        const d = await hentBil(b.id, userId);
        return ok({
          lagret: true,
          car_id: b.id,
          bil: `${b.merke} ${b.modell}`,
          vraket: { dato: b.salgsdato, vrakpant_kr: kr(b.salgspris), km: b.sluttKm },
          verditap_kr: kr(d?.okonomi.verditap),
          totalt_kr: kr(d?.okonomi.totalkostnad),
        });
      }),
  );

  server.registerTool(
    "update_entry",
    {
      title: "Endre oppføring",
      description:
        "Retter en oppføring (dato/presisjon, kategori, beløp, km, verksted, notat, kilde, reparasjonstype). Felter som utelates beholdes; null tømmer km/verksted/notat/kilde/reparasjonstype. Endres kategorien til noe annet enn reparasjon, fjernes typen.",
      inputSchema: {
        entry_id: z.number().int().positive(),
        date: datoEllerDel.optional(),
        date_precision: presisjon.optional(),
        category: KATEGORI_ZOD.optional(),
        repair_type: reparasjonstype.nullable().optional(),
        amount_kr: krBelop.optional(),
        km: kmFelt.nullable().optional(),
        workshop: z.string().max(200).nullable().optional(),
        note: z.string().max(2000).nullable().optional(),
        source: kildeFelt.nullable().optional(),
      },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        const e = await t.endreOppforing(userId, a.entry_id, {
          dato: a.date,
          datoPresisjon: a.date_precision,
          kategori: a.category,
          belop: a.amount_kr == null ? undefined : tilOre(a.amount_kr),
          km: a.km,
          verksted: a.workshop,
          notat: a.note,
          kilde: a.source,
          reparasjonstype: a.repair_type,
        });
        t.oppdaterSider(e.vehicleId);
        return ok({ lagret: true, ...oppforingUt(e) });
      }),
  );

  server.registerTool(
    "delete_entry",
    {
      title: "Slett oppføring",
      description:
        "Sletter en oppføring. Krever confirm: true – spør brukeren først. Kan angres med restore_entry i 30 dager. Vedlegg blir liggende på bilen.",
      inputSchema: { entry_id: z.number().int().positive(), confirm: z.boolean().describe("Må være true") },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    (a) =>
      kjor(async () => {
        if (!a.confirm) return feil("Sletting krever confirm: true. Bekreft med brukeren først.");
        const r = await t.slettOppforingMyk(userId, a.entry_id);
        t.oppdaterSider(r.bil.id);
        return ok({
          slettet: true,
          deleted_id: r.slettetId,
          oppforing: oppforingUt(r.entry),
          angre: `restore_entry med deleted_id ${r.slettetId} (innen 30 dager)`,
        });
      }),
  );

  server.registerTool(
    "restore_entry",
    {
      title: "Gjenopprett oppføring",
      description: "Gjenoppretter en slettet oppføring (innen 30 dager), inkludert km-avlesning og vedlegg.",
      inputSchema: { deleted_id: z.number().int().positive().describe("Fra delete_entry eller list_deleted_entries") },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const e = await t.gjenopprettOppforing(userId, a.deleted_id);
        t.oppdaterSider(e.vehicleId);
        return ok({ gjenopprettet: true, ...oppforingUt(e) });
      }),
  );

  server.registerTool(
    "list_deleted_entries",
    {
      title: "Nylig slettede oppføringer",
      description: "Oppføringer slettet de siste 30 dagene, som kan gjenopprettes med restore_entry.",
      inputSchema: { car_id: bilId },
      annotations: LES,
    },
    ({ car_id }) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, car_id);
        const rader = await t.nyligSlettet(bil.id);
        return ok(rader.map((r) => ({ deleted_id: r.id, slettet: r.slettet.toISOString(), ...oppforingUt(r.data as unknown as Entry) })));
      }),
  );

  // ---------- Dokumenter ----------

  server.registerTool(
    "create_upload_link",
    {
      title: "Opplastingslenke",
      description:
        "Lager en lenke brukeren kan åpne på mobilen for å laste opp bilder/PDF (kamera eller filer) til en bil, eventuelt knyttet til en oppføring og med dokumenttype. Virker uten innlogging i 24 timer.",
      inputSchema: {
        car_id: bilId,
        entry_id: z.number().int().positive().optional(),
        document_type: z.enum(DOKUMENTTYPER).optional(),
      },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        return ok({ bil: `${bil.merke} ${bil.modell}`, ...(await opplastingslenke(bil.id, a.entry_id, a.document_type ?? null)) });
      }),
  );

  server.registerTool(
    "set_document_type",
    {
      title: "Sett dokumenttype",
      description: "Setter type på et opplastet dokument (f.eks. kjøpekontrakt eller kontrollseddel), slik at det vises riktig under Dokumenter.",
      inputSchema: { document_id: z.number().int().positive(), document_type: z.enum(DOKUMENTTYPER).nullable() },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        const vid = await settDokumenttype(userId, a.document_id, a.document_type);
        t.oppdaterSider(vid);
        return ok({ lagret: true, document_id: a.document_id, dokumenttype: a.document_type });
      }),
  );

  server.registerTool(
    "update_document",
    {
      title: "Oppdater dokument",
      description:
        "Setter dato, km-stand, leverandør, navn og type på et dokument. Km legges inn i km-historikken. Felter som utelates beholdes, null tømmer. Bekreft verdier lest fra dokumentet med brukeren først.",
      inputSchema: {
        document_id: z.number().int().positive(),
        date: z.string().nullable().optional().describe("Dato for dokumentet/servicen/kontrollen, ÅÅÅÅ-MM-DD"),
        km: z.number().int().min(0).nullable().optional(),
        supplier: z.string().nullable().optional().describe("Leverandør eller bedrift"),
        name: z.string().nullable().optional().describe("Eget navn. null gir automatisk navn"),
        document_type: z.enum(DOKUMENTTYPER).nullable().optional(),
      },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        const naa = await krevVedlegg(userId, a.document_id, "skriv");
        if (!naa) return feil("Fant ikke dokumentet.");
        const v = naa.vedlegg;
        const velg = <T,>(ny: T | undefined, gammel: T) => (ny === undefined ? gammel : ny);
        const rad = await oppdaterDokument(userId, a.document_id, {
          ...sjekkMeta({ tittel: velg(a.name, v.tittel), dokumentDato: velg(a.date, v.dokumentDato), km: velg(a.km, v.km), leverandor: velg(a.supplier, v.leverandor) }),
          dokumenttype: velg(a.document_type, v.dokumenttype),
        });
        t.oppdaterSider(rad.vehicleId);
        return ok({ lagret: true, document_id: rad.id, dokumenttype: rad.dokumenttype, dato: rad.dokumentDato, km: rad.km, leverandor: rad.leverandor });
      }),
  );

  // ---------- Faste kostnader, lading, kandidater, handlingsliste ----------

  server.registerTool(
    "upsert_recurring",
    {
      title: "Opprett eller endre fast kostnad",
      description:
        "Oppretter en gjentakende post (forsikring, garasjeleie, abonnement …) eller endrer en eksisterende med recurring_id. Oppføringer lages automatisk for hver periode, aldri to ganger for samme periode. Perioder som allerede har startet fylles inn ved opprettelse. Sett active: false for å pause.",
      inputSchema: {
        car_id: bilId,
        recurring_id: z.number().int().positive().optional().describe("Utelat for å opprette ny"),
        category: KATEGORI_ZOD.optional().describe("Må være løpende kategori. Påkrevd ved opprettelse."),
        description: z.string().max(200).nullable().optional(),
        amount_kr: krBelop.optional().describe("Beløp per periode i kroner. Påkrevd ved opprettelse."),
        frequency: z.enum(BETALINGSFREKVENSER).optional().describe("maanedlig, kvartalsvis eller aarlig. Påkrevd ved opprettelse."),
        start_date: z.string().regex(ISO).optional().describe("Påkrevd ved opprettelse"),
        end_date: z.string().regex(ISO).nullable().optional(),
        active: z.boolean().optional(),
      },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const felt = {
          kategori: a.category,
          beskrivelse: a.description,
          belop: a.amount_kr === undefined ? undefined : tilOre(a.amount_kr),
          frekvens: a.frequency,
          startDato: a.start_date,
          sluttDato: a.end_date,
          aktiv: a.active,
        };
        if (a.recurring_id) {
          const r = await okonomi.endrePost(userId, a.recurring_id, Object.fromEntries(Object.entries(felt).filter(([, v]) => v !== undefined)));
          t.oppdaterSider(bil.id);
          return ok({ lagret: true, recurring_id: a.recurring_id, ...r });
        }
        if (!a.category || a.amount_kr === undefined || !a.frequency || !a.start_date) return feil("Ved opprettelse kreves category, amount_kr, frequency og start_date.");
        const r = await okonomi.opprettPost(userId, { vehicleId: bil.id, kategori: a.category, beskrivelse: a.description ?? null, belop: tilOre(a.amount_kr), frekvens: a.frequency, startDato: a.start_date, sluttDato: a.end_date ?? null });
        t.oppdaterSider(bil.id);
        return ok({ lagret: true, car_id: bil.id, ...r, lenke: lenke(`/kostnader/faste?bil=${bil.id}`) });
      }),
  );

  server.registerTool(
    "upsert_insurance",
    {
      title: "Ny eller endret forsikringsavtale",
      description:
        "Registrerer en ny forsikringsavtale (f.eks. ved bytte av selskap, også før den starter), en tidligere avtale, eller endrer en eksisterende med insurance_id fra get_car. En ny avtale avslutter den løpende dagen før start_date, og historikken beholdes. Er premie og betaling kjent, føres avtalen som fast kostnad fra start_date (ikke lag en egen med upsert_recurring). Km ved bytte leses av avlesningene når den ikke oppgis.",
      inputSchema: {
        car_id: bilId,
        insurance_id: z.number().int().positive().optional().describe("Utelat for å registrere en ny avtale"),
        ...avtaleFelter,
        start_date: z.string().regex(ISO).optional().describe("Første dag avtalen gjelder. Påkrevd for ny avtale."),
        end_date: z.string().regex(ISO).nullable().optional().describe("Siste dag avtalen gjelder. Utelat for en løpende avtale."),
        end_km: kmFelt.nullable().optional().describe("Km-stand da avtalen sluttet"),
      },
      annotations: ENDRE,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const data = { ...tilAvtale(a), fraDato: a.start_date, tilDato: a.end_date, sluttKm: a.end_km };
        const r = await lagreAvtaleMedKostnad(userId, bil.id, a.insurance_id ?? null, data);
        t.oppdaterSider(bil.id);
        const d = (await hentBil(bil.id, userId))!;
        return ok({ lagret: true, car_id: bil.id, insurance_id: r.id, forsikringsavtaler: avtalerMedKm(d.avtaler, d.kmPunkter, iDag()).map(avtaleUt), lenke: lenke(`/biler/${bil.id}?fane=forsikring`) });
      }),
  );

  server.registerTool(
    "add_charging",
    {
      title: "Registrer lading",
      description: "Registrerer en lading av elbil som løpende kostnad (kategori lading). Oppgi kWh og enten totalbeløp eller kr per kWh; den andre regnes ut.",
      inputSchema: {
        car_id: bilId,
        date: dato,
        kwh: z.number().positive().max(500),
        amount_kr: krBelop.optional().describe("Totalbeløp i kroner"),
        price_per_kwh_kr: z.number().min(0).max(100).optional().describe("Kroner per kWh"),
        location: z.enum(LADESTEDER).describe("hjemme, jobb eller offentlig"),
        km: kmFelt.optional(),
        note: z.string().max(500).optional(),
      },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const bil = await t.velgBil(userId, a.car_id);
        const e = await okonomi.registrerLading({
          userId,
          vehicleId: bil.id,
          dato: a.date ?? iDag(),
          kwh: a.kwh,
          belop: a.amount_kr == null ? null : tilOre(a.amount_kr),
          orePerKwh: a.price_per_kwh_kr == null ? null : Math.round(a.price_per_kwh_kr * 10000) / 100,
          sted: a.location,
          km: a.km ?? null,
          notat: a.note ?? null,
        });
        t.oppdaterSider(bil.id);
        return ok({ lagret: true, entry_id: e.id, kr: kr(e.belop), kwh: a.kwh, kr_per_kwh: e.orePerKwh == null ? null : Number(e.orePerKwh) / 100, sted: a.location });
      }),
  );

  server.registerTool(
    "add_candidate",
    {
      title: "Ny kandidat til sammenligning",
      description: "Legger til en bil du vurderer å kjøpe, så den vises som «estimat»-kolonne i Sammenlign biler. Felt som mangler gir «ikke beregnet», ikke 0.",
      inputSchema: {
        name: z.string().min(1).max(100),
        price_kr: krBelop,
        insurance_kr_per_year: krBelop.optional(),
        value_loss_kr_per_year: krBelop.optional(),
        consumption: z.number().min(0).max(100).optional().describe("Forbruk"),
        consumption_unit: z.enum(["kwh_per_100km", "l_per_mil"]).optional(),
        energy_price_kr: z.number().min(0).max(100).optional().describe("Kr per kWh eller liter. Utelat for elbil for å bruke ditt eget snitt fra lading."),
        note: z.string().max(1000).optional(),
      },
      annotations: SKRIV,
    },
    (a) =>
      kjor(async () => {
        const k = await okonomi.opprettKandidat(userId, {
          navn: a.name,
          pris: tilOre(a.price_kr),
          forsikringPerAar: a.insurance_kr_per_year == null ? null : tilOre(a.insurance_kr_per_year),
          verditapPerAar: a.value_loss_kr_per_year == null ? null : tilOre(a.value_loss_kr_per_year),
          forbruk: a.consumption ?? null,
          forbrukEnhet: a.consumption_unit ?? (a.consumption != null ? "kwh_per_100km" : null),
          energipris: a.energy_price_kr == null ? null : tilOre(a.energy_price_kr),
          notat: a.note ?? null,
        });
        return ok({ lagret: true, candidate_id: k.id, lenke: lenke("/sammenligning") });
      }),
  );

  server.registerTool(
    "get_attention_list",
    {
      title: "Hva trenger oppmerksomhet?",
      description:
        "Samme liste som «Trenger oppmerksomhet» i Garasjen: forsikringsgrense nær, manglende/gammel verdivurdering, SkyttelPASS-import som ikke dekker forrige måned, frister og gammel km-avlesning. alvor: na (haster), bor (bør gjøres), info.",
      inputSchema: {},
      annotations: LES,
    },
    () =>
      kjor(async () => {
        const [bruker] = await db.select({ id: appUser.id, fristDager: appUser.fristDager }).from(appUser).where(eq(appUser.id, userId));
        if (!bruker) return feil("Fant ikke brukeren.");
        const f = await hentForside(bruker);
        return ok({
          antall: f.punkter.length,
          punkter: f.punkter.map((p) => ({ car_id: p.vehicleId, alvor: p.alvor === "na" ? "na" : p.alvor, tittel: p.tittel, tekst: p.tekst, handling: p.knapp.tekst, lenke: lenke(p.knapp.href) })),
        });
      }),
  );

  return server;
}
