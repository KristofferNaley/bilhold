import Link from "next/link";
import { krevBruker } from "@/lib/auth";
import { hentSammenligning } from "@/lib/data-sammenlign";
import { Tidslinje } from "@/components/Tidslinje";
import { KATEGORI_NAVN, km, kr, krPerKm } from "@/lib/format";
import { BekreftKnapp } from "@/components/knapper";
import type { Celle, Kolonne, Mangel } from "@/lib/calc/sammenlign";
import { fjernKandidat } from "./actions";
import { KandidatSkjema } from "./KandidatSkjema";

export const metadata = { title: "Sammenlign biler – Bilhold" };
export const dynamic = "force-dynamic";

const MANGEL: Record<Mangel, string> = {
  kjopspris: "Legg inn kjøpspris",
  kjopsdato: "Legg inn kjøpsdato",
  verdivurdering: "Legg inn verdivurdering",
  salgspris: "Legg inn salgspris",
  km: "Legg inn km-stand",
  kandidat: "Fyll ut kandidaten",
};

const hrefFor = (k: Kolonne, m: Mangel): string => {
  if (k.type === "kandidat") return "#kandidater";
  switch (m) {
    case "verdivurdering": return `/biler/${k.id}#verdi`;
    case "km": return `/biler/${k.id}?fane=km`;
    case "salgspris":
    case "kjopsdato":
    case "kjopspris": return `/biler/${k.id}?rediger=kjop`;
    default: return `/biler/${k.id}`;
  }
};

/** «ikke beregnet» + lenke til det som mangler. Aldri 0. */
function Verdi({ k, c, fmt }: { k: Kolonne; c: Celle; fmt: (n: number) => string }) {
  if (c.verdi != null) return <>{fmt(c.verdi)}</>;
  return (
    <span className="text-dempet">
      <span className="italic">ikke beregnet</span>
      {c.mangler && (
        <Link href={hrefFor(k, c.mangler)} className="block text-xs lenke not-italic">
          {MANGEL[c.mangler]}
        </Link>
      )}
    </span>
  );
}

const RADER: { navn: string; hent: (k: Kolonne) => Celle; fmt: (n: number) => string }[] = [
  { navn: "Kjøpspris", hent: (k) => k.kjopspris, fmt: kr },
  { navn: "Km per år", hent: (k) => k.kmPerAar, fmt: km },
  { navn: "Drift per måned", hent: (k) => k.driftPerMnd, fmt: kr },
  { navn: "Kr/km drift", hent: (k) => k.krPerKmDrift, fmt: krPerKm },
  { navn: "Verditap per år", hent: (k) => k.verditapPerAar, fmt: kr },
  { navn: "Kr/km totalt", hent: (k) => k.krPerKmTotalt, fmt: krPerKm },
];

export default async function Sammenligning() {
  const d = await hentSammenligning((await krevBruker()).id);
  const kolonner: Kolonne[] = [...d.biler, ...d.kandidatKolonner];
  const aar = [...d.perAar.aar].sort((a, b) => a.aar - b.aar);
  const maks = Math.max(...aar.map((a) => a.totalt), 1);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Sammenlign biler</h1>

      {d.park.length === 0 ? (
        <p className="muted">Ingen biler ennå.</p>
      ) : (
        <>
          <section className="card space-y-3">
            <h2 className="h2">Tidslinje</h2>
            <Tidslinje
              idag={d.idag}
              eierskap={d.park.map((b) => ({ id: b.bil.id, navn: `${b.bil.merke} ${b.bil.modell}`, regnr: b.bil.regnr, fra: b.bil.kjopsdato, til: b.bil.salgsdato, avslutning: b.bil.avslutning }))}
            />
          </section>

          <section className="card space-y-3" aria-labelledby="tabell-tittel">
            <h2 id="tabell-tittel" className="h2">Nøkkeltall</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">Sammenligning av biler og kandidater</caption>
                <thead>
                  <tr className="border-b border-kant text-left text-xs text-dempet">
                    <th scope="col" className="py-2 pr-3 font-medium"><span className="sr-only">Mål</span></th>
                    {kolonner.map((k) => (
                      <th key={`${k.type}-${k.id}`} scope="col" className="px-3 py-2 text-right font-medium">
                        <span className="block text-sm text-tekst">{k.navn}</span>
                        {k.type === "kandidat" && <span className="rounded bg-kant px-1.5 py-0.5 text-[10px]">estimat</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-kant">
                  {RADER.map((r) => (
                    <tr key={r.navn}>
                      <th scope="row" className="py-2.5 pr-3 text-left font-normal text-dempet">{r.navn}</th>
                      {kolonner.map((k) => (
                        <td key={`${k.type}-${k.id}`} className="px-3 py-2.5 text-right tabular-nums">
                          <Verdi k={k} c={r.hent(k)} fmt={r.fmt} />
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" className="py-2.5 pr-3 text-left font-normal text-dempet">Største kategori</th>
                    {kolonner.map((k) => (
                      <td key={`${k.type}-${k.id}`} className="px-3 py-2.5 text-right">
                        {k.storsteKategori ? KATEGORI_NAVN[k.storsteKategori] : <span className="text-dempet italic">{k.type === "kandidat" ? "–" : "ikke beregnet"}</span>}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-dempet">
              Kandidater regnes ut fra forbruk og forsikring du oppgir, med dine faktiske km, bompenger og parkering siste 12 måneder
              {d.aktivNavn ? ` (fra ${d.aktivNavn})` : ""}. Biler du fortsatt eier bruker siste verdivurdering for verditap.
            </p>
          </section>

          <section className="card space-y-3" aria-labelledby="aar-tittel">
            <h2 id="aar-tittel" className="h2">Kostnad per år</h2>
            {aar.length === 0 ? (
              <p className="text-sm muted">Ingen kostnader ennå.</p>
            ) : (
              <>
                <div className="flex gap-4 text-xs text-dempet">
                  <span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-accent" />Drift</span>
                  <span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-dempet" />Verditap</span>
                  {aar.some((a) => a.avgift > 0) && <span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-advarsel" />Omregistrering</span>}
                </div>
                <ul className="space-y-2">
                  {aar.map((a) => (
                    <li key={a.aar} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 text-sm" title={`${a.aar}: drift ${kr(a.drift)}, verditap ${kr(a.verditap)}${a.avgift > 0 ? `, omregistrering ${kr(a.avgift)}` : ""}`}>
                      <span className="tabular-nums font-medium">{a.aar}</span>
                      <div className="flex h-4 overflow-hidden rounded" role="img" aria-label={`${a.aar}: drift ${kr(a.drift)}, verditap ${kr(a.verditap)}${a.avgift > 0 ? `, omregistrering ${kr(a.avgift)}` : ""}`}>
                        <div className="bg-accent" style={{ width: `${(a.drift / maks) * 100}%` }} />
                        <div className="bg-dempet" style={{ width: `${(a.verditap / maks) * 100}%` }} />
                        {a.avgift > 0 && <div className="bg-advarsel" style={{ width: `${(a.avgift / maks) * 100}%` }} />}
                      </div>
                      <span className="tabular-nums font-semibold whitespace-nowrap">
                        {kr(a.totalt)}
                        {(a.verditapEstimat || a.driftAnslatt > 0) && <span className="ml-1 text-xs font-normal text-dempet">est.</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                {d.perAar.ufordelt > 0 && <p className="text-xs text-dempet">{kr(d.perAar.ufordelt)} kunne ikke plasseres i et år fordi kjøpsdato mangler.</p>}
              </>
            )}
          </section>
        </>
      )}

      <section id="kandidater" className="card scroll-mt-4 space-y-4" aria-labelledby="kand-tittel">
        <h2 id="kand-tittel" className="h2">Kandidater</h2>
        {d.kandidater.length > 0 && (
          <ul className="divide-y divide-kant text-sm">
            {d.kandidater.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-2 py-2">
                <span>{k.navn} <span className="text-dempet">· {kr(k.pris)}</span></span>
                <form action={fjernKandidat}>
                  <input type="hidden" name="id" value={k.id} />
                  <BekreftKnapp sporsmal={`Slette kandidaten «${k.navn}»?`} className="text-xs text-feil hover:underline">Slett</BekreftKnapp>
                </form>
              </li>
            ))}
          </ul>
        )}
        <KandidatSkjema />
      </section>
    </div>
  );
}
