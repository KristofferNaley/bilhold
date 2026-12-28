import { KATEGORI_GRUPPE } from "@/lib/kategorier";
import type { KategoriSum } from "@/lib/calc";
import type { GruppeSum } from "@/lib/calc/kostnadsgrupper";
import { KATEGORI_KORT, kr } from "@/lib/format";

/** Linjer som alltid vises under Løpende, også uten oppføringer, så bompenger og parkering aldri flyter sammen. */
const FASTE_LOPENDE = ["bompenger", "parkering", "forsikring"] as const;

function Linje({ navn, belop }: { navn: string; belop: number | null }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-dempet">{navn}</span>
      {belop == null ? <span className="text-dempet">ikke registrert</span> : <span className="tabular-nums">{kr(belop)}</span>}
    </div>
  );
}

function Gruppe({ navn, beskrivelse, farge, gruppe, linjer }: { navn: string; beskrivelse: string; farge: string; gruppe: GruppeSum; linjer: { navn: string; belop: number | null }[] }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <span aria-hidden className={`h-2.5 w-2.5 rounded-[3px] ${farge}`} />
        <h3 className="text-sm font-semibold">{navn}</h3>
        <span className="ml-auto font-bold tabular-nums">{kr(gruppe.belop)}</span>
      </div>
      <p className="-mt-1.5 text-xs text-dempet">{beskrivelse}</p>
      {linjer.map((l) => (
        <Linje key={l.navn} {...l} />
      ))}
    </div>
  );
}

/** «Hva koster bilen?»: driftskostnad delt i Hendelser og Løpende. Under Løpende har hver kategori sin egen linje. */
export function HvaKosterBilen({ hendelse, lopende, antall }: { hendelse: GruppeSum; lopende: GruppeSum; antall: number }) {
  const total = hendelse.belop + lopende.belop;
  const linjeFor = (k: KategoriSum) => ({ navn: KATEGORI_KORT[k.kategori], belop: k.belop });
  const lopendeLinjer = [
    ...FASTE_LOPENDE.map((kat) => {
      const funnet = lopende.kategorier.find((k) => k.kategori === kat);
      return { navn: KATEGORI_KORT[kat], belop: funnet ? funnet.belop : null };
    }),
    ...lopende.kategorier.filter((k) => !(FASTE_LOPENDE as readonly string[]).includes(k.kategori)).map(linjeFor),
  ];
  return (
    <section className="card flex flex-col gap-4" aria-labelledby="hva-koster">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="hva-koster" className="h2">
          Hva koster bilen?
        </h2>
        <span className="text-[13px] text-dempet">
          Drift i eierperioden · {kr(total)} · {antall} oppføringer
        </span>
      </div>
      {total > 0 && (
        <div role="img" aria-label={`Hendelser ${kr(hendelse.belop)}, løpende ${kr(lopende.belop)}`} className="flex h-3.5 gap-0.5 overflow-hidden rounded-[7px]">
          {hendelse.belop > 0 && <div style={{ flex: hendelse.belop }} className="bg-hendelse" />}
          {lopende.belop > 0 && <div style={{ flex: lopende.belop }} className="bg-lopende stripet" />}
        </div>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Gruppe
          navn="Hendelser"
          beskrivelse="Verksted, dekk, EU-kontroll, reparasjoner"
          farge="bg-hendelse"
          gruppe={hendelse}
          linjer={hendelse.kategorier.length ? hendelse.kategorier.map(linjeFor) : [{ navn: "Ingen ennå", belop: null }]}
        />
        <Gruppe navn="Løpende" beskrivelse="Bompenger, parkering, forsikring, lading" farge="bg-lopende stripet" gruppe={lopende} linjer={lopendeLinjer} />
      </div>
    </section>
  );
}
