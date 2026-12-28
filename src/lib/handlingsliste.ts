/**
 * «Trenger oppmerksomhet» på forsiden. Hver regel er en egen ren funksjon som tar bare det den trenger
 * og returnerer punkter (eller null). `byggHandlingsliste` setter dem sammen for en bil og sorterer.
 *
 * Alvor: «na» (oransje, handling nå), «bor» (blå, bør gjøres), «info» (grå).
 * Hvert punkt har én knapp som går rett til riktig sted.
 */
import { dagerMellom, leggTilMnd, sisteDagForrigeMaaned } from "./dato";
import { budsjettBruk } from "./budsjett";
import { grenseAndel, kmSiste12Mnd, prognoseGrense } from "./calc/forsikring";
import type { Avlesning } from "./calc/kmPerAar";
import { KATEGORI_NAVN, datoKort, fmtKm, paaminnelseNavn } from "./format";
import type { PaaminnelseMedForfall } from "./reminders";

export type Alvor = "na" | "bor" | "info";

export interface Punkt {
  id: string;
  vehicleId: number;
  alvor: Alvor;
  tittel: string;
  tekst: string;
  knapp: { tekst: string; href: string };
}

export const FORSIKRING_VARSEL_ANDEL = 0.9;
export const KM_AVLESNING_MAKS_DAGER = 60;
export const VERDIVURDERING_MAKS_MND = 12;
export const STANDARD_FRIST_DAGER = 30;

const bilHref = (id: number, q = "") => `/biler/${id}${q}`;

/** 1. Forsikringsgrense: km siste 12 mnd ≥ 90 % av grensen. */
export function regelForsikringsgrense(i: {
  vehicleId: number;
  avlesninger: ReadonlyArray<Avlesning>;
  grense: number | null;
  fornyelse: string | null;
  idag: string;
  /** Km-stand ved start av avtalen. Gir da bruk i avtaleperioden i stedet for siste 12 mnd. */
  startKm?: number | null;
  /** Dato avtalen startet. Km under en tidligere avtale teller da ikke. */
  fra?: string | null;
  /** Siste dag avtalen gjelder, når den er sagt opp */
  til?: string | null;
}): Punkt | null {
  const prog = i.fornyelse ? prognoseGrense({ avlesninger: i.avlesninger, grense: i.grense ?? 0, fornyelse: i.fornyelse, idag: i.idag, startKm: i.startKm, fra: i.fra, til: i.til }) : null;
  const fraStart = (i.startKm != null || !!i.fra) && prog != null;
  const k12 = fraStart ? { km: prog.kmHittil } : kmSiste12Mnd(i.avlesninger);
  const andel = k12 ? grenseAndel(k12.km, i.grense) : null;
  if (!k12 || !i.grense || andel == null || andel < FORSIKRING_VARSEL_ANDEL) return null;
  const over = andel >= 1 || prog?.naasFoerFornyelse === true;
  const ekstra = prog?.grenseNaas && prog.naasFoerFornyelse ? ` Grensen nås ca. ${datoKort(prog.grenseNaas)}, før ${prog.slutt === prog.fornyelse ? "fornyelsen" : "avtalen slutter"}.` : "";
  return {
    id: `forsikring-km-${i.vehicleId}`,
    vehicleId: i.vehicleId,
    alvor: over ? "na" : "bor",
    tittel: andel >= 1 ? "Over km-grensen i forsikringen" : "Nær km-grensen i forsikringen",
    tekst: `${fmtKm(k12.km)} av ${fmtKm(i.grense)} km ${fraStart ? "i avtaleperioden" : "siste 12 mnd"}.${ekstra}`,
    knapp: { tekst: "Åpne forsikring", href: bilHref(i.vehicleId, "?rediger=forsikring") },
  };
}

export interface BudsjettInput {
  aar: number;
  type: "hendelse" | "lopende" | null;
  belop: number;
}

/** 2. Budsjett: mangler for neste år (fra 1. desember), eller ≥ 80 % / 100 % brukt. */
export function regelBudsjett(i: {
  vehicleId: number;
  idag: string;
  budsjetter: ReadonlyArray<BudsjettInput>;
  /** Brukt hittil i inneværende år */
  brukt: { samlet: number; hendelse: number; lopende: number };
}): Punkt[] {
  const aar = Number(i.idag.slice(0, 4));
  const maaned = Number(i.idag.slice(5, 7));
  const res: Punkt[] = [];
  const href = bilHref(i.vehicleId, "?fane=kostnader#budsjett");
  if (maaned === 12 && !i.budsjetter.some((b) => b.aar === aar + 1)) {
    res.push({
      id: `budsjett-mangler-${i.vehicleId}-${aar + 1}`,
      vehicleId: i.vehicleId,
      alvor: "bor",
      tittel: `Budsjett for ${aar + 1} mangler`,
      tekst: `Sett et budsjett før året begynner.`,
      knapp: { tekst: "Sett budsjett", href },
    });
  }
  const navn = { null: "Samlet budsjett", hendelse: "Budsjett for hendelser", lopende: "Budsjett for løpende" } as const;
  for (const b of i.budsjetter.filter((x) => x.aar === aar)) {
    const brukt = b.type === null ? i.brukt.samlet : i.brukt[b.type];
    const bruk = budsjettBruk(brukt, b.belop);
    if (!bruk || bruk.nivaa === "ok") continue;
    const prosent = Math.floor(bruk.andel * 100);
    res.push({
      id: `budsjett-${bruk.nivaa}-${i.vehicleId}-${b.type ?? "samlet"}`,
      vehicleId: i.vehicleId,
      alvor: bruk.nivaa === "over" ? "na" : "bor",
      tittel: bruk.nivaa === "over" ? `${navn[b.type ?? "null"]} er brukt opp` : `${navn[b.type ?? "null"]}: ${prosent} % brukt`,
      tekst: `${Math.round(brukt / 100).toLocaleString("nb-NO")} av ${Math.round(b.belop / 100).toLocaleString("nb-NO")} kr i ${aar}.`,
      knapp: { tekst: "Se budsjett", href },
    });
  }
  return res;
}

/** 3. Verdivurdering mangler, eller den eldste (nyeste registrerte) er over 12 mnd gammel. */
export function regelVerdivurdering(i: { vehicleId: number; sisteVurdering: string | null; idag: string }): Punkt | null {
  const ny = {
    id: `verdi-${i.vehicleId}`,
    vehicleId: i.vehicleId,
    alvor: "bor" as const,
    knapp: { tekst: "Legg inn verdi", href: bilHref(i.vehicleId, "?fane=oversikt#verdi") },
  };
  if (!i.sisteVurdering) return { ...ny, tittel: "Verdivurdering mangler", tekst: "Uten verdi kan verditap ikke beregnes." };
  if (i.sisteVurdering < leggTilMnd(i.idag, -VERDIVURDERING_MAKS_MND)) {
    return { ...ny, tittel: "Verdivurderingen er gammel", tekst: `Siste er fra ${datoKort(i.sisteVurdering)}, over 12 mnd siden.` };
  }
  return null;
}

/** 4. Løpende import (SkyttelPASS) dekker ikke hele forrige måned. `dekkerTil` null = ingen import og ingen bomdata. */
export function regelImport(i: { vehicleId: number; dekkerTil: string | null; idag: string }): Punkt | null {
  if (!i.dekkerTil) return null;
  const maal = sisteDagForrigeMaaned(i.idag);
  if (i.dekkerTil >= maal) return null;
  return {
    id: `import-${i.vehicleId}`,
    vehicleId: i.vehicleId,
    alvor: "bor",
    tittel: "Bompengeimporten er ufullstendig",
    tekst: `Siste import dekker til ${datoKort(i.dekkerTil)}; forrige måned slutter ${datoKort(maal)}.`,
    knapp: { tekst: "Gå til løpende", href: `/kostnader?bil=${i.vehicleId}&fane=lopende&kategori=bompenger` },
  };
}

/** 5. Frister (EU-kontroll, service, påminnelser) innen `fristDager`, og neste frist som grå info. */
export function regelFrister(i: {
  vehicleId: number;
  forfall: ReadonlyArray<PaaminnelseMedForfall<unknown>>;
  fristDager: number;
  idag: string;
}): Punkt[] {
  const res: Punkt[] = [];
  const vist = new Set<string>();
  for (const f of i.forfall) {
    const d = f.forfall.gjenstaarDager;
    const forfalt = f.forfall.status === "forfalt";
    const naerDato = d != null && d <= i.fristDager;
    const naerKm = f.forfall.status === "snart" && f.forfall.gjenstaarKm != null && (d == null || d > i.fristDager);
    if (!forfalt && !naerDato && !naerKm) continue;
    const navn = paaminnelseNavn(f.type);
    vist.add(f.type);
    const deler: string[] = [];
    if (d != null) deler.push(d < 0 ? `${-d} dager over fristen (${datoKort(f.forfall.nesteDato!)})` : d === 0 ? "i dag" : `om ${d} dager (${datoKort(f.forfall.nesteDato!)})`);
    if (f.forfall.gjenstaarKm != null && (forfalt || naerKm)) {
      deler.push(f.forfall.gjenstaarKm < 0 ? `${fmtKm(-f.forfall.gjenstaarKm)} km over` : `${fmtKm(f.forfall.gjenstaarKm)} km igjen`);
    }
    res.push({
      id: `frist-${i.vehicleId}-${f.type}`,
      vehicleId: i.vehicleId,
      alvor: forfalt ? "na" : "bor",
      tittel: forfalt ? `${navn} er forfalt` : `${navn} nærmer seg`,
      tekst: deler.join(" · "),
      knapp: f.type === "eu_kontroll" ? { tekst: "Se EU-kontroll", href: bilHref(i.vehicleId, "?fane=oversikt") } : { tekst: "Se påminnelse", href: bilHref(i.vehicleId, "?fane=oversikt#paaminnelser") },
    });
  }
  // Neste frist som ikke allerede vises
  const neste = i.forfall
    .filter((f) => !vist.has(f.type) && f.forfall.nesteDato && f.forfall.gjenstaarDager != null && f.forfall.gjenstaarDager >= 0)
    .sort((a, b) => a.forfall.gjenstaarDager! - b.forfall.gjenstaarDager!)[0];
  if (neste) {
    res.push({
      id: `neste-frist-${i.vehicleId}`,
      vehicleId: i.vehicleId,
      alvor: "info",
      tittel: `Neste frist: ${paaminnelseNavn(neste.type)}`,
      tekst: `${datoKort(neste.forfall.nesteDato!)} (om ${neste.forfall.gjenstaarDager} dager)`,
      knapp: { tekst: "Se frister", href: bilHref(i.vehicleId, "?fane=oversikt#paaminnelser") },
    });
  }
  return res;
}

/** 6. Siste km-avlesning er eldre enn 60 dager (eller finnes ikke). */
export function regelKmAvlesning(i: { vehicleId: number; sisteAvlesning: string | null; idag: string }): Punkt | null {
  const knapp = { tekst: "Registrer km", href: bilHref(i.vehicleId, "?fane=km") };
  if (!i.sisteAvlesning) return { id: `km-${i.vehicleId}`, vehicleId: i.vehicleId, alvor: "bor", tittel: "Ingen km-avlesninger", tekst: "Registrer km-stand for å få nøkkeltall.", knapp };
  const dager = dagerMellom(i.sisteAvlesning, i.idag);
  if (dager <= KM_AVLESNING_MAKS_DAGER) return null;
  return { id: `km-${i.vehicleId}`, vehicleId: i.vehicleId, alvor: "bor", tittel: "Km-avlesningen er gammel", tekst: `Siste er fra ${datoKort(i.sisteAvlesning)} (${dager} dager siden).`, knapp };
}

const RANG: Record<Alvor, number> = { na: 0, bor: 1, info: 2 };
export const sorterPunkter = (p: Punkt[]) => [...p].sort((a, b) => RANG[a.alvor] - RANG[b.alvor]);

export interface HandlingsBil {
  vehicleId: number;
  avlesninger: Avlesning[];
  forsikringKmGrense: number | null;
  forsikringStartKm?: number | null;
  forsikringFornyelse: string | null;
  forsikringFra?: string | null;
  forsikringTil?: string | null;
  budsjetter: BudsjettInput[];
  brukt: { samlet: number; hendelse: number; lopende: number };
  sisteVurdering: string | null;
  importDekkerTil: string | null;
  forfall: ReadonlyArray<PaaminnelseMedForfall<unknown>>;
}

/** Alle regler for én aktiv bil. */
export function byggHandlingsliste(b: HandlingsBil, opt: { idag: string; fristDager: number }): Punkt[] {
  const siste = b.avlesninger.reduce<string | null>((m, a) => (!m || a.dato > m ? a.dato : m), null);
  const p: (Punkt | null)[] = [
    regelForsikringsgrense({ vehicleId: b.vehicleId, avlesninger: b.avlesninger, grense: b.forsikringKmGrense, fornyelse: b.forsikringFornyelse, idag: opt.idag, startKm: b.forsikringStartKm, fra: b.forsikringFra, til: b.forsikringTil }),
    ...regelBudsjett({ vehicleId: b.vehicleId, idag: opt.idag, budsjetter: b.budsjetter, brukt: b.brukt }),
    regelVerdivurdering({ vehicleId: b.vehicleId, sisteVurdering: b.sisteVurdering, idag: opt.idag }),
    regelImport({ vehicleId: b.vehicleId, dekkerTil: b.importDekkerTil, idag: opt.idag }),
    ...regelFrister({ vehicleId: b.vehicleId, forfall: b.forfall, fristDager: opt.fristDager, idag: opt.idag }),
    regelKmAvlesning({ vehicleId: b.vehicleId, sisteAvlesning: siste, idag: opt.idag }),
  ];
  return sorterPunkter(p.filter((x): x is Punkt => x !== null));
}

export { KATEGORI_NAVN };
