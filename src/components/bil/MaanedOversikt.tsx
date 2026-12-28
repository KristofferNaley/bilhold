import Link from "next/link";
import { KategoriIkon } from "@/components/Ikon";
import { KATEGORI_KORT, dato, kr } from "@/lib/format";
import { KATEGORI_GRUPPE, type Kategori } from "@/lib/kategorier";
import type { KostnadRad, Periode } from "@/lib/kostnader";
import { POSTGRUPPER, POSTGRUPPE_NAVN, lagOversikt, posterIKolonne, samletIKolonne, valgtKolonne, type Kolonnepost, type Postgruppe } from "@/lib/maanedsoversikt";

const FARGE: Record<Postgruppe, string> = { faste: "bg-faste", bruk: "bg-bruk", verksted: "bg-verksted" };
/** Beløp uten «kr», til stolper og tabell der enheten er gitt */
const tall = (ore: number) => kr(ore).replace(/\s*kr$/, "");
const HOYDE = 200;

interface Props {
  rader: KostnadRad[];
  periode: Periode;
  idag: string;
  /** Valgt måned eller år fra adressen */
  valgt: string | undefined;
  kolonneHref: (nokkel: string) => string;
  listeHref: (kategori: Kategori) => string;
}

/** Månedsvisningen: stolper per måned, det valgte månedens poster, og alle poster i en tabell. */
export function MaanedOversikt({ rader, periode, idag, valgt, kolonneHref, listeHref }: Props) {
  const o = lagOversikt(rader, periode, idag);
  const v = valgtKolonne(o, valgt);
  if (o.poster.length === 0) return <section className="card"><p className="text-sm muted">Ingen utgifter i denne perioden.</p></section>;
  const maks = Math.max(1, ...o.kolonner.map((k) => k.sum));
  const periodeTekst = periode.type === "aar" ? `i ${periode.aar}` : periode.type === "12m" ? "siste 12 mnd" : "totalt";
  const perAar = periode.type === "alle";
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card flex min-w-0 flex-col gap-4" aria-labelledby="per-maaned">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="per-maaned" className="h2">{perAar ? "Kostnad per år" : "Kostnad per måned"}</h2>
            <span className="text-sm text-dempet tabular-nums">{kr(o.sum)} {periodeTekst}</span>
          </div>
          <div className="mt-auto grid gap-0.5 sm:gap-1" style={{ gridTemplateColumns: `repeat(${o.kolonner.length}, minmax(0, 1fr))` }}>
            {o.kolonner.map((k) => {
              const er = k === v;
              return (
                <Link
                  key={k.nokkel}
                  href={kolonneHref(k.nokkel)}
                  scroll={false}
                  aria-current={er ? "true" : undefined}
                  aria-label={`${k.lang}: ${kr(k.sum)}`}
                  title={`${k.lang}: ${kr(k.sum)}`}
                  className={`flex min-w-0 flex-col items-center justify-end gap-1.5 rounded-lg px-0.5 py-2 text-[11px] tabular-nums sm:px-1 sm:text-[13px] ${er ? "bg-accent-mykt font-semibold text-tekst" : "text-dempet hover:bg-kant/50"}`}
                >
                  <span className="hidden sm:block">{k.sum > 0 ? tall(k.sum) : ""}</span>
                  <span className="flex w-full max-w-11 flex-col gap-0.5 overflow-hidden rounded-t">
                    {[...POSTGRUPPER].reverse().map((g) => k.grupper[g] > 0 && <span key={g} className={FARGE[g]} style={{ height: Math.max(2, Math.round((k.grupper[g] / maks) * HOYDE)) }} />)}
                  </span>
                  {/* «jan 26» går over to linjer, så alle får samme høyde og stolpene står på samme grunnlinje */}
                  <span className={periode.type === "12m" ? "min-h-[3em] text-center leading-normal" : undefined}>{k.kort}</span>
                </Link>
              );
            })}
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-1.5 text-sm">
            {POSTGRUPPER.map((g) => (
              <div key={g} className="flex items-center gap-2">
                <dt className="flex items-center gap-2 text-dempet">
                  <span aria-hidden className={`h-2.5 w-2.5 rounded-[3px] ${FARGE[g]}`} />
                  {POSTGRUPPE_NAVN[g]}
                </dt>
                <dd className="font-semibold tabular-nums">{kr(o.grupper[g])}</dd>
              </div>
            ))}
          </dl>
        </section>
        {v && <Valgt navn={v.lang} nokkel={v.nokkel} sum={v.sum} alle={rader} poster={posterIKolonne(rader, periode, idag, v.nokkel)} listeHref={listeHref} />}
      </div>

      <section className="card space-y-2" aria-labelledby="alle-poster">
        <h2 id="alle-poster" className="h2">Alle poster</h2>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Alle poster, kan rulles sideveis">
          <table className="w-full border-separate border-spacing-0 text-sm tabular-nums">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 border-b border-kant bg-flate py-2.5 pr-3 text-left font-medium text-dempet">Post</th>
                {o.kolonner.map((k) => (
                  <th key={k.nokkel} scope="col" className={`border-b border-kant px-1.5 py-2.5 text-right font-medium text-dempet ${k === v ? "bg-accent-mykt" : ""}`}>{k.kort}</th>
                ))}
                {o.udatert > 0 && <th scope="col" className="border-b border-kant px-1.5 py-2.5 text-right font-medium text-dempet">Uten {perAar ? "år" : "måned"}</th>}
                <th scope="col" className="border-b border-kant py-2.5 pl-3 text-right font-medium text-dempet">Sum</th>
              </tr>
            </thead>
            <tbody>
              {o.poster.map((p) => (
                <tr key={p.kategori}>
                  <th scope="row" className="sticky left-0 border-b border-kant bg-flate py-2.5 pr-3 text-left font-medium">
                    <Link href={listeHref(p.kategori)} className="hover:underline">{KATEGORI_KORT[p.kategori]}</Link>
                  </th>
                  {p.belop.map((b, i) => (
                    <td key={o.kolonner[i]!.nokkel} className={`border-b border-kant px-1.5 py-2.5 text-right whitespace-nowrap ${o.kolonner[i] === v ? "bg-accent-mykt" : ""} ${b ? "" : "text-dempet"}`}>{b ? tall(b) : "–"}</td>
                  ))}
                  {o.udatert > 0 && <td className="border-b border-kant px-1.5 py-2.5 text-right whitespace-nowrap">{p.udatert ? tall(p.udatert) : "–"}</td>}
                  <td className="border-b border-kant py-2.5 pl-3 text-right font-semibold whitespace-nowrap">{tall(p.sum)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="font-semibold">
              <tr>
                <th scope="row" className="sticky left-0 bg-flate py-2.5 pr-3 text-left">Sum</th>
                {o.kolonner.map((k) => (
                  <td key={k.nokkel} className={`px-1.5 py-2.5 text-right whitespace-nowrap ${k === v ? "bg-accent-mykt" : ""}`}>{k.sum ? tall(k.sum) : "–"}</td>
                ))}
                {o.udatert > 0 && <td className="px-1.5 py-2.5 text-right whitespace-nowrap">{tall(o.udatert)}</td>}
                <td className="py-2.5 pl-3 text-right whitespace-nowrap">{tall(o.sum)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {o.udatert > 0 && <p className="text-[13px] text-dempet">{kr(o.udatert)} mangler {perAar ? "årstall" : "måned"}, og er bare med i summen.</p>}
      </section>
    </div>
  );
}

function undertekst({ rader }: Kolonnepost): string {
  if (rader.length > 1) return `${rader.length} oppføringer`;
  const r = rader[0]!;
  return [r.datoPresisjon === "dag" ? dato(r.dato) : null, r.notat ?? r.verksted ?? r.kilde].filter(Boolean).join(" · ") || "1 oppføring";
}

function Valgt({ navn, nokkel, sum, alle, poster, listeHref }: { navn: string; nokkel: string; sum: number; alle: KostnadRad[]; poster: Kolonnepost[]; listeHref: Props["listeHref"] }) {
  const iFjor = `${Number(nokkel.slice(0, 4)) - 1}${nokkel.slice(4)}`;
  const foer = samletIKolonne(alle, iFjor);
  return (
    <section className="card" aria-labelledby="valgt-maaned">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="valgt-maaned" className="h2 first-letter:uppercase">{navn}</h2>
        <span className="tall text-xl whitespace-nowrap tabular-nums">{kr(sum)}</span>
      </div>
      <p className="mb-3 text-[13px] text-dempet">{foer == null ? "Ingen utgifter å sammenligne med året før" : `${kr(foer)} ${nokkel.length === 4 ? "året før" : "samme måned året før"}`}</p>
      {poster.length === 0 && <p className="border-t border-kant pt-3 text-sm text-dempet">Ingen utgifter.</p>}
      <ul>
        {poster.map((p) => (
          <li key={p.kategori} className="border-t border-kant">
            {/* Én oppføring åpnes direkte, flere går til listen */}
            <Link href={p.rader.length === 1 ? `/oppforing/${p.rader[0]!.id}/rediger` : listeHref(p.kategori)} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-kant/50">
              <span className="text-dempet"><KategoriIkon kategori={p.kategori} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{KATEGORI_KORT[p.kategori]}</span>
                <span className="block truncate text-[13px] text-dempet">{undertekst(p)}</span>
              </span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{kr(p.belop)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Lenke til listen for en kategori på Kostnader-siden. */
export const kategoriListe = (bil: string, periode: string, kategori: Kategori) =>
  `/kostnader?${new URLSearchParams({ bil, periode, fane: KATEGORI_GRUPPE[kategori] === "hendelse" ? "hendelser" : "lopende", kategori })}`;
