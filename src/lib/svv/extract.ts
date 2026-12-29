import { iDag } from "../dato";
import type { EnkeltOppslagKjoretoydata, KjoretoydataResponse } from "./types";

/** Felter vi foreslår i skjemaet. Alt kan overstyres manuelt. */
export interface SvvUttrekk {
  regnr: string | null;
  understellsnummer: string | null;
  merke: string | null;
  modell: string | null;
  /**
   * SVV har ikke årsmodell. Vi foreslår året for første registrering (også i utlandet),
   * med første registrering i Norge som reserve. Kan avvike fra faktisk årsmodell.
   */
  aarsmodell: number | null;
  drivstofftype: string | null;
  euFrist: string | null;
  euSistGodkjent: string | null;
  /** Dato nåværende eier registrerte bilen. Bare riktig hvis du er nåværende eier. */
  foreslattKjopsdato: string | null;
  registreringsstatus: string | null;
  /** Kodeverdi, f.eks. "REGISTRERT", "AVREGISTRERT", "VRAKET" (sett i ekte svar) */
  registreringsstatusKode: string | null;
  avregistrertDato: string | null;
  erVraket: boolean;
}

/** Normaliserer kjennemerke: store bokstaver, uten mellomrom og bindestrek. */
export function normaliserRegnr(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

/** Kjennemerke er 2–7 tegn (ordinært, veteran eller personlig). */
export function erGyldigRegnr(regnr: string): boolean {
  return /^[A-ZÆØÅ0-9]{2,7}$/.test(regnr);
}

const isoDato = (s: string | undefined | null): string | null => {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : iDag(d);
};

const tekst = (s: string | undefined | null): string | null => {
  const t = s?.trim();
  return t ? t : null;
};

/** Første kjøretøy i svaret, eller null. */
export function forsteKjoretoy(svar: KjoretoydataResponse): EnkeltOppslagKjoretoydata | null {
  return svar.kjoretoydataListe?.[0] ?? null;
}

export function hentUttrekk(k: EnkeltOppslagKjoretoydata): SvvUttrekk {
  const tg = k.godkjenning?.tekniskGodkjenning;
  const generelt = tg?.tekniskeData?.generelt;

  const drivstoffMiljo = (tg?.tekniskeData?.miljodata?.miljoOgdrivstoffGruppe ?? [])
    .map((g) => tekst(g.drivstoffKodeMiljodata?.kodeNavn))
    .filter((x): x is string => x != null);
  const drivstoffMotor = (tg?.tekniskeData?.motorOgDrivverk?.motor ?? [])
    .flatMap((m) => m.drivstoff ?? [])
    .map((d) => tekst(d.drivstoffKode?.kodeNavn))
    .filter((x): x is string => x != null);
  const drivstoff = [...new Set(drivstoffMiljo.length ? drivstoffMiljo : drivstoffMotor)];

  const forsteReg =
    isoDato(k.godkjenning?.forstegangsGodkjenning?.forstegangRegistrertDato) ??
    isoDato(k.forstegangsregistrering?.registrertForstegangNorgeDato);

  return {
    regnr: tekst(k.kjoretoyId?.kjennemerke),
    understellsnummer: tekst(k.kjoretoyId?.understellsnummer),
    merke: tekst(generelt?.merke?.[0]?.merke),
    modell: tekst(generelt?.handelsbetegnelse?.[0]) ?? tekst(generelt?.typebetegnelse),
    aarsmodell: forsteReg ? Number(forsteReg.slice(0, 4)) : null,
    drivstofftype: drivstoff.length ? drivstoff.join(" / ") : null,
    euFrist: isoDato(k.periodiskKjoretoyKontroll?.kontrollfrist),
    euSistGodkjent: isoDato(k.periodiskKjoretoyKontroll?.sistGodkjent),
    foreslattKjopsdato: isoDato(k.registrering?.registrertForstegangPaEierskap),
    registreringsstatus: tekst(k.registrering?.registreringsstatus?.kodeBeskrivelse),
    registreringsstatusKode: tekst(k.registrering?.registreringsstatus?.kodeVerdi),
    avregistrertDato: isoDato(k.registrering?.avregistrertSidenDato),
    erVraket: erVraketStatus(k.registrering?.registreringsstatus?.kodeVerdi),
  };
}

/**
 * Nærliggende kjennemerker for et regnr uten treff: to naboer byttet om (EL12345 → EL13245, EL12354 …).
 * Bare i tallgruppen, siden det er der feil oftest skjer. Maks 6 forslag.
 */
export function naboRegnr(regnr: string): string[] {
  const r = normaliserRegnr(regnr);
  const m = /^([A-ZÆØÅ]*)(\d+)$/.exec(r);
  if (!m) return [];
  const [, bokstaver, tall] = m as unknown as [string, string, string];
  const res = new Set<string>();
  for (let i = 0; i < tall.length - 1; i++) {
    if (tall[i] === tall[i + 1]) continue;
    const t = tall.slice(0, i) + tall[i + 1] + tall[i] + tall.slice(i + 2);
    res.add(bokstaver + t);
  }
  return [...res].filter((x) => x !== r && erGyldigRegnr(x)).slice(0, 6);
}

/**
 * Skal understellsnummeret fra SVV settes inn? Ja når feltet er tomt eller verdien der kom fra SVV.
 * Et nummer brukeren har skrevet selv, beholdes. Det har ingen kilde, eller kilden "manuell".
 */
export function brukVinFraSvv(vin: string | null | undefined, kilde: string | undefined): boolean {
  return !vin?.trim() || kilde === "svv";
}

/** SVV-statuskode for vraket kjøretøy. Ekte svar: { kodeVerdi: "VRAKET", kodeNavn: "Endelig avregistrert Vraket" }. */
export function erVraketStatus(kode: string | null | undefined): boolean {
  return (kode ?? "").toUpperCase() === "VRAKET";
}
