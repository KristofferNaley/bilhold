import type { MaanedSum } from "@/lib/calc/kostnadsgrupper";
import { dato, kr } from "@/lib/format";

const MND_KORT = ["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"];
const MND_LANG = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];

/**
 * Søylediagram per måned for én kategori (bompenger). Siste måned er delvis hvis `delvisTil` er satt.
 * Tallene står også i en skjult tabell for skjermlesere.
 */
export function MaanedsStolper({ tittel, kilde, maaneder, delvisTil }: { tittel: string; kilde?: string; maaneder: MaanedSum[]; delvisTil?: string }) {
  const maks = Math.max(1, ...maaneder.map((m) => m.belop));
  const siste = maaneder[maaneder.length - 1];
  const fullstendige = delvisTil ? maaneder.slice(0, -1) : maaneder;
  const med = fullstendige.filter((m) => m.antall > 0);
  const snitt = med.length ? Math.round(med.reduce((a, m) => a + m.belop, 0) / med.length) : null;
  const navn = (m: MaanedSum) => MND_LANG[Number(m.maaned.slice(5)) - 1];
  return (
    <section className="card flex flex-col gap-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="h2">{tittel}</h2>
        {kilde && <span className="text-xs text-dempet">{kilde}</span>}
      </div>
      <div aria-hidden className="flex h-[120px] items-end gap-2">
        {maaneder.map((m, i) => {
          const delvis = !!delvisTil && m === siste;
          return (
            <div key={m.maaned} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${navn(m)}: ${kr(m.belop)}`}>
              {/* Egen boks, så prosenten regnes av plassen over månedsnavnet og høye stolper ikke krymper */}
              <div className="flex min-h-0 w-full flex-1 items-end">
                <div style={{ height: `${m.belop > 0 ? Math.max(3, (m.belop / maks) * 100) : 0}%` }} className={`w-full rounded-t bg-lopende ${delvis ? "opacity-60" : ""}`} />
              </div>
              <span className="text-[11px] text-dempet">{MND_KORT[Number(m.maaned.slice(5)) - 1]}</span>
            </div>
          );
        })}
      </div>
      <table className="sr-only">
        <caption>{tittel}</caption>
        <thead>
          <tr>
            <th>Måned</th>
            <th>Beløp</th>
          </tr>
        </thead>
        <tbody>
          {maaneder.map((m) => (
            <tr key={m.maaned}>
              <th>{`${navn(m)} ${m.maaned.slice(0, 4)}`}</th>
              <td>{kr(m.belop)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[13px] text-dempet">
        {snitt != null ? `Snitt ${MND_KORT[Number(fullstendige[0]!.maaned.slice(5)) - 1]}–${MND_KORT[Number(fullstendige[fullstendige.length - 1]!.maaned.slice(5)) - 1]}: ${kr(snitt)}/mnd` : "Ingen fullstendige måneder ennå"}
        {delvisTil && ` · ${navn(siste!)} t.o.m. ${dato(delvisTil).slice(0, 5)}`}
      </p>
    </section>
  );
}
