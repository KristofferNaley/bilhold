import type { Avlesning } from "@/lib/calc/kmPerAar";
import { MAKS_DAGER_MELLOM, flyttMaaned, kmPerAarOgMaaned, kmPerMaaned, type KmMaaned } from "@/lib/calc/kmPerMaaned";
import { MND_KORT, MND_LANG, km } from "@/lib/format";

const HOYDE = 180;
const tall = (n: number) => km(n).replace(/\s*km$/, "");
const navn = (m: string) => `${MND_LANG[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const forbehold = (m: KmMaaned) => [m.anslag && "anslag", m.delvis && "ikke hele måneden"].filter(Boolean).join(", ");
const beskrivelse = (m: KmMaaned) => `${navn(m.maaned)}: ${m.km == null ? "ingen avlesninger" : km(m.km)}${forbehold(m) ? ` (${forbehold(m)})` : ""}`;

/** Km per måned siste 13 måneder, så siste måned står sammen med samme måned året før. Under: år mot år. */
export function KmMaaneder({ avlesninger, sluttDato, kmGrense }: { avlesninger: Avlesning[]; sluttDato: string; kmGrense: number | null }) {
  const aar = kmPerAarOgMaaned(avlesninger);
  if (aar.length === 0) {
    return (
      <section className="card space-y-1">
        <h2 className="h2">Km per måned</h2>
        <p className="text-sm text-dempet">Trenger minst to avlesninger på ulike datoer. Legg inn km-stand rundt hvert månedsskifte, så blir månedene riktige.</p>
      </section>
    );
  }
  const til = sluttDato.slice(0, 7);
  const mnd = kmPerMaaned(avlesninger, flyttMaaned(til, -12), til);
  const perMnd = kmGrense ? Math.round(kmGrense / 12) : null;
  const maks = Math.max(1, perMnd ?? 0, ...mnd.map((m) => m.km ?? 0));
  const px = (n: number) => Math.round((n / maks) * HOYDE);
  const hele = mnd.filter((m) => m.km != null && !m.delvis);
  const snitt = hele.length ? Math.round(hele.reduce((s, m) => s + m.km!, 0) / hele.length) : null;
  const harAnslag = aar.some((a) => a.maaneder.some((m) => m.anslag));
  const harDelvis = aar.some((a) => a.maaneder.some((m) => m.delvis));
  const maksAlle = Math.max(1, ...aar.flatMap((a) => a.maaneder.map((m) => m.km ?? 0)));
  return (
    <>
      <section className="card space-y-4" aria-labelledby="km-maaned">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="km-maaned" className="h2">Km per måned</h2>
          {snitt != null && <span className="text-sm text-dempet tabular-nums">Snitt {km(snitt)} per måned</span>}
        </div>
        {/* Tallene står også i tabellen under, så stolpene er skjult for skjermlesere */}
        <div aria-hidden className="grid gap-0.5 sm:gap-1" style={{ gridTemplateColumns: `repeat(${mnd.length}, minmax(0, 1fr))` }}>
          {mnd.map((m, i) => (
            <div key={m.maaned} title={beskrivelse(m)} className="flex min-w-0 flex-col items-center text-[11px] tabular-nums text-dempet sm:text-[13px]">
              <div className="relative flex w-full flex-col items-center justify-end" style={{ height: HOYDE + 24 }}>
                {perMnd != null && (
                  <span className="absolute z-10 border-t-[1.5px] border-dashed border-dempet" style={{ bottom: px(perMnd), left: i === 0 ? 0 : -4, right: 0 }} />
                )}
                <span className="relative z-20 mb-1 hidden bg-flate px-0.5 sm:block">{m.km == null ? "–" : tall(m.km)}</span>
                <span className={`w-full max-w-6 rounded-t bg-bruk ${m.anslag ? "stripet" : ""} ${m.delvis ? "opacity-60" : ""}`} style={{ height: m.km ? Math.max(2, px(m.km)) : 0 }} />
              </div>
              <span className="w-full border-t border-kant pt-1.5 text-center leading-normal">
                {MND_KORT[Number(m.maaned.slice(5)) - 1]}
                {(i === 0 || m.maaned.endsWith("-01")) && <span className="block">{`’${m.maaned.slice(2, 4)}`}</span>}
              </span>
            </div>
          ))}
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-dempet">
          {perMnd != null && (
            <li className="flex items-center gap-2">
              <span aria-hidden className="w-5 border-t-[1.5px] border-dashed border-dempet" />
              {km(perMnd)} per måned gir {km(kmGrense)} i året, grensen i forsikringen
            </li>
          )}
          {mnd.some((m) => m.anslag) && (
            <li className="flex items-center gap-2">
              <span aria-hidden className="stripet h-3 w-3 rounded-[3px] bg-bruk" />
              Anslag: over {MAKS_DAGER_MELLOM} dager mellom avlesningene
            </li>
          )}
          {mnd.some((m) => m.delvis) && (
            <li className="flex items-center gap-2">
              <span aria-hidden className="h-3 w-3 rounded-[3px] bg-bruk opacity-60" />
              Avlesningene dekker ikke hele måneden
            </li>
          )}
        </ul>
      </section>

      <section className="card space-y-2" aria-labelledby="km-aar">
        <h2 id="km-aar" className="h2">Samme måned, år for år</h2>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Km per måned og år, kan rulles sideveis">
          <table className="w-full border-separate border-spacing-0.5 text-sm tabular-nums">
            <thead>
              <tr className="text-dempet">
                <th scope="col" className="sticky left-0 bg-flate py-2 pr-3 text-left font-medium">År</th>
                {MND_KORT.map((m) => <th key={m} scope="col" className="px-1.5 py-2 text-right font-medium">{m}</th>)}
                <th scope="col" className="py-2 pl-3 text-right font-medium">Sum</th>
              </tr>
            </thead>
            <tbody>
              {aar.map((a) => (
                <tr key={a.aar}>
                  <th scope="row" className="sticky left-0 bg-flate py-2 pr-3 text-left font-medium">{a.aar}</th>
                  {a.maaneder.map((m) => (
                    <td
                      key={m.maaned}
                      title={beskrivelse(m)}
                      className={`rounded px-1.5 py-2 text-right whitespace-nowrap ${m.km == null ? "text-dempet" : m.anslag ? "italic" : ""}`}
                      // Mørkere felt = flere km. Tallet står alltid der, så fargen er bare til hjelp.
                      style={m.km ? { backgroundColor: `color-mix(in oklab, var(--bruk) ${Math.round((m.km / maksAlle) * 45)}%, var(--flate))` } : undefined}
                    >
                      {m.km == null ? "–" : `${m.anslag ? "≈ " : ""}${tall(m.km)}${m.delvis ? "*" : ""}`}
                    </td>
                  ))}
                  <td className="py-2 pl-3 text-right font-semibold whitespace-nowrap">{tall(a.sum)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(harAnslag || harDelvis) && (
          <p className="text-[13px] text-dempet">
            {harAnslag && "≈ er anslag, fordelt jevnt mellom to avlesninger. "}
            {harDelvis && "* dekker ikke hele måneden."}
          </p>
        )}
      </section>
    </>
  );
}
