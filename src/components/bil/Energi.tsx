import Link from "next/link";
import type { Entry } from "@/db/schema";
import { KATEGORI_KORT, MND_KORT, MND_LANG, datoMedPresisjon, kr } from "@/lib/format";
import { energiAar, energiPerMaaned, type EnergiMaaned } from "@/lib/calc/energi";
import { LADESTED_NAVN } from "@/lib/kategorier";

/** Så mange måneder vises åpne i loggen. Resten ligger bak «Vis eldre». */
const AAPNE_MAANEDER = 3;

const tall = (n: number, des = 0) => n.toLocaleString("nb-NO", { minimumFractionDigits: des, maximumFractionDigits: des });
const mndNr = (m: string) => Number(m.slice(5, 7)) - 1;
const stor = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const antall = (n: number, en: string, flere: string) => `${n} ${n === 1 ? en : flere}`;

/** «44 ladinger», «3 fyllinger» eller begge for hybrider. */
function antallTekst(rader: Entry[]): string {
  const l = rader.filter((r) => r.kategori === "lading").length;
  const d = rader.length - l;
  return [l > 0 && antall(l, "lading", "ladinger"), d > 0 && antall(d, "fylling", "fyllinger")].filter(Boolean).join(" og ");
}

/** Lading er gul som ellers på siden, drivstoff blå. De to skilles også ved fargeblindhet. */
const FARGE = { lading: "bg-lopende", drivstoff: "bg-faste" } as const;
const sumAv = (rader: Entry[], k: keyof typeof FARGE) => rader.reduce((a, r) => (r.kategori === k ? a + r.belop : a), 0);

const lesEnergi = (entries: Entry[]) => entries.filter((e) => e.kategori === "lading" || e.kategori === "drivstoff");

/** Betalt i valgt år, med stolper per måned. År styres av ?periode=. */
export function EnergiSum({ bilId, entries, periode }: { bilId: number; entries: Entry[]; periode?: string }) {
  const alle = lesEnergi(entries);
  const aar = energiAar(alle);
  const valgt = periode && aar.includes(periode) ? periode : aar[0];
  if (!valgt) return null;
  const mnd = energiPerMaaned(alle, valgt);
  const rader = mnd.flatMap((m) => m.rader);
  const maks = Math.max(1, ...mnd.map((m) => m.belop));
  const kwh = rader.reduce((a, r) => a + (r.kwh ?? 0), 0);
  const harLading = rader.some((r) => r.kategori === "lading");
  const harDrivstoff = rader.some((r) => r.kategori === "drivstoff");
  const hva = harLading && harDrivstoff ? "lading og drivstoff" : harLading ? "lading" : "drivstoff";

  return (
    <section className="card flex min-w-0 flex-col gap-5" aria-labelledby="energi-sum">
      <div className="flex flex-wrap items-start justify-between gap-3.5">
        <div>
          <h2 id="energi-sum" className="font-sans text-sm text-dempet">Betalt for {hva} i {valgt}</h2>
          <div className="tall text-4xl leading-tight">{kr(rader.reduce((a, r) => a + r.belop, 0))}</div>
          {harLading && harDrivstoff && (
            <dl className="my-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {(["lading", "drivstoff"] as const).map((k) => (
                <div key={k} className="flex items-center gap-2">
                  <span aria-hidden className={`h-2.5 w-2.5 rounded-[3px] ${FARGE[k]}`} />
                  <dt className="text-dempet">{KATEGORI_KORT[k]}</dt>
                  <dd className="font-semibold tabular-nums">{kr(sumAv(rader, k))}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="text-sm text-dempet">{antallTekst(rader)} registrert{kwh > 0 && `, ${tall(kwh)} kWh`}</p>
        </div>
        {aar.length > 1 && (
          <nav className="flex flex-wrap gap-2" aria-label="År">
            {aar.map((a) => (
              <Link
                key={a}
                href={`/lading?bil=${bilId}&periode=${a}`}
                scroll={false}
                aria-current={a === valgt ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-full border px-3.5 text-sm ${a === valgt ? "border-accent bg-accent-mykt font-semibold" : "border-kant-sterk hover:bg-kant/50"}`}
              >
                {a}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div aria-hidden className="mt-auto grid h-60 grid-cols-12 gap-1 sm:gap-2">
        {mnd.map((m) => (
          <div key={m.maaned} className="flex min-w-0 flex-col items-center gap-1.5 text-[11px] tabular-nums sm:text-[13px]">
            {/* Tallet ligger rett over stolpen, så høyden regnes av plassen som er igjen */}
            <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-end">
              <span className="mb-1.5 shrink-0">{m.belop > 0 ? tall(m.belop / 100) : "–"}</span>
              {m.belop > 0 && (
                <div style={{ height: `${Math.max(2, (m.belop / maks) * 85)}%` }} className="flex w-full max-w-11 flex-col gap-0.5 overflow-hidden rounded-t">
                  {(["drivstoff", "lading"] as const).map((k) => sumAv(m.rader, k) > 0 && <div key={k} style={{ flex: sumAv(m.rader, k) }} className={FARGE[k]} />)}
                </div>
              )}
            </div>
            <span className="text-dempet">{MND_KORT[mndNr(m.maaned)]}</span>
          </div>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>Betalt per måned i {valgt}</caption>
          <tbody>
            {mnd.map((m) => (
              <tr key={m.maaned}>
                <th scope="row">{MND_LANG[mndNr(m.maaned)]}</th>
                <td>{m.belop > 0 ? kr(m.belop) : "Ingenting registrert"}</td>
                {harLading && harDrivstoff && <td>Lading {kr(sumAv(m.rader, "lading"))}, drivstoff {kr(sumAv(m.rader, "drivstoff"))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Maaned({ m, kanEndre }: { m: EnergiMaaned<Entry>; kanEndre: boolean }) {
  return (
    <section aria-label={`${MND_LANG[mndNr(m.maaned)]} ${m.maaned.slice(0, 4)}`}>
      <h3 className="flex justify-between gap-3 pb-2 font-semibold">
        <span>{stor(MND_LANG[mndNr(m.maaned)]!)} <span className="font-normal text-dempet">{antallTekst(m.rader)}</span></span>
        <span className="tabular-nums">{kr(m.belop)}</span>
      </h3>
      <ul>
        {m.rader.map((r) => {
          const lading = r.kategori === "lading";
          const navn = r.notat || r.verksted || (lading ? "Lading" : "Drivstoff");
          const sted = lading ? (r.ladested ? LADESTED_NAVN[r.ladested] : null) : "Drivstoff";
          const dag = r.datoPresisjon === "dag" ? `${Number(r.dato.slice(8, 10))}. ${MND_KORT[mndNr(r.dato)]}` : datoMedPresisjon(r.dato, r.datoPresisjon);
          return (
            <li key={r.id} className="flex items-center gap-3 border-t border-kant py-2.5 text-[15px] tabular-nums">
              <span className="w-16 shrink-0 text-dempet sm:w-28">{dag}</span>
              <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                <span className="block min-w-0 break-words sm:flex-1">
                  {kanEndre ? <Link href={`/oppforing/${r.id}/rediger`} className="hover:underline">{navn}</Link> : navn}
                </span>
                <span className="block text-[13px] text-dempet sm:flex sm:w-56 sm:shrink-0 sm:justify-between sm:text-[15px]">
                  <span>{sted}</span>
                  {sted && r.kwh != null && <span className="sm:hidden">, </span>}
                  {r.kwh != null && <span>{tall(r.kwh, 1)} kWh</span>}
                </span>
              </span>
              <span className="shrink-0 text-right sm:w-28">{kr(r.belop)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Hver lading og fylling i valgt år, samlet per måned med nyeste først. */
export function EnergiLogg({ entries, periode, kanEndre }: { entries: Entry[]; periode?: string; kanEndre: boolean }) {
  const alle = lesEnergi(entries);
  const aar = energiAar(alle);
  const valgt = periode && aar.includes(periode) ? periode : aar[0];
  if (!valgt) return null;
  const mnd = energiPerMaaned(alle, valgt).filter((m) => m.rader.length > 0).reverse();
  const eldre = mnd.slice(AAPNE_MAANEDER);
  const antallEldre = eldre.reduce((a, m) => a + m.rader.length, 0);
  return (
    <section className="card space-y-5" aria-labelledby="energi-logg">
      <h2 id="energi-logg" className="h2">{alle.some((r) => r.kategori === "drivstoff") ? "Logg" : "Ladelogg"}</h2>
      {mnd.slice(0, AAPNE_MAANEDER).map((m) => <Maaned key={m.maaned} m={m} kanEndre={kanEndre} />)}
      {eldre.length > 0 && (
        <details key={valgt} className="group">
          <summary className="btn cursor-pointer list-none border-kant-sterk [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Vis {antallEldre} eldre fra {valgt}</span>
            <span className="hidden group-open:inline">Skjul eldre</span>
          </summary>
          <div className="mt-5 space-y-5">{eldre.map((m) => <Maaned key={m.maaned} m={m} kanEndre={kanEndre} />)}</div>
        </details>
      )}
    </section>
  );
}
