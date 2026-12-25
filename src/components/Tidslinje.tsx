import Link from "next/link";
import type { AarRad } from "@/lib/calc/perAar";
import { dato, kr } from "@/lib/format";

interface Eierskap {
  id: number;
  navn: string;
  regnr: string;
  fra: string | null;
  til: string | null; // null = aktiv
  avslutning: "solgt" | "vraket" | null;
}

const tilAar = (d: string) => Number(d.slice(0, 4)) + (Number(d.slice(5, 7)) - 1) / 12 + (Number(d.slice(8, 10)) - 1) / 365;

/** Eierskap som stolper langs en årsakse. Biler uten kjøpsdato listes under. */
export function Tidslinje({ eierskap, idag }: { eierskap: Eierskap[]; idag: string }) {
  const kjente = eierskap.filter((e) => e.fra).sort((a, b) => a.fra!.localeCompare(b.fra!));
  const ukjente = eierskap.filter((e) => !e.fra);
  if (kjente.length === 0) return <p className="text-sm muted">Ingen biler med kjøpsdato ennå.</p>;
  const start = Math.floor(tilAar(kjente[0]!.fra!));
  const slutt = Math.floor(tilAar(idag)) + 1;
  const span = slutt - start;
  const x = (d: string) => ((tilAar(d) - start) / span) * 100;
  const aar = Array.from({ length: span + 1 }, (_, i) => start + i);
  const steg = span > 12 ? Math.ceil(span / 8) : 1;

  return (
    <div className="space-y-2">
      <div className="relative">
        {/* Årsrutenett */}
        <div className="pointer-events-none absolute inset-0">
          {aar.map((a) => (
            <div key={a} className="absolute top-0 bottom-6 border-l border-kant" style={{ left: `${((a - start) / span) * 100}%` }} />
          ))}
        </div>
        <ul className="relative space-y-1.5 pb-6">
          {kjente.map((e) => {
            const venstre = x(e.fra!);
            const hoyre = x(e.til ?? idag);
            const bredde = Math.max(hoyre - venstre, 0.8);
            const tekst = `${e.navn} (${e.regnr}): ${dato(e.fra)} – ${e.til ? `${dato(e.til)} (${e.avslutning === "vraket" ? "vraket" : "solgt"})` : "nå"}`;
            return (
              <li key={e.id} className="relative h-10" title={tekst}>
                {/* Navnet står over stolpen, venstrejustert mot start eller høyrejustert mot slutt etter plass */}
                <Link
                  href={`/biler/${e.id}`}
                  className="absolute top-0 text-xs font-medium whitespace-nowrap hover:underline"
                  style={venstre < 55 ? { left: `${venstre}%` } : { right: `${100 - hoyre}%` }}
                >
                  {e.navn}
                  {!e.til && <span className="ml-1 text-accent-lenke">· nå</span>}
                  {e.avslutning === "vraket" && <span className="ml-1 muted">· vraket</span>}
                </Link>
                <Link
                  href={`/biler/${e.id}`}
                  aria-label={tekst}
                  className={`absolute bottom-0 h-4 rounded-r ${e.til ? "bg-accent/75" : "bg-accent"}`}
                  style={{ left: `${venstre}%`, width: `${bredde}%`, minWidth: "4px" }}
                />
              </li>
            );
          })}
        </ul>
        <div className="absolute inset-x-0 bottom-0 h-5 text-[10px] text-dempet">
          {aar.map((a, i) =>
            i % steg === 0 ? (
              <span key={a} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${((a - start) / span) * 100}%` }}>
                {a}
              </span>
            ) : null,
          )}
        </div>
      </div>
      {ukjente.length > 0 && <p className="text-xs muted">Uten kjøpsdato: {ukjente.map((e) => e.navn).join(", ")}.</p>}
    </div>
  );
}

/** Total bilkostnad per år: tabell med stolpe for totalen (én serie, én farge). */
export function KostnadPerAar({ rader, ufordelt }: { rader: AarRad[]; ufordelt: number }) {
  if (rader.length === 0) return <p className="text-sm muted">Ingen kostnader ennå.</p>;
  const maks = Math.max(...rader.map((r) => r.totalt), 1);
  return (
    <div className="space-y-2">
      <table className="w-full text-sm">
        <thead className="text-left text-xs tracking-wide text-dempet uppercase">
          <tr>
            <th className="py-1 pr-2 font-medium">År</th>
            <th className="hidden py-1 font-medium sm:table-cell" aria-hidden />
            <th className="py-1 pl-2 text-right font-medium">Drift</th>
            <th className="py-1 pl-2 text-right font-medium">Verditap</th>
            <th className="py-1 pl-2 text-right font-medium">Totalt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-kant">
          {rader.map((r) => (
            <tr key={r.aar} title={`${r.aar}: drift ${kr(r.drift)}, verditap ${kr(r.verditap)}, totalt ${kr(r.totalt)}`}>
              <td className="py-1.5 pr-2 font-medium tabular-nums">{r.aar}</td>
              <td className="hidden w-1/3 py-1.5 sm:table-cell">
                <div className="h-2.5 rounded-r bg-accent" style={{ width: `${Math.max(1, (r.totalt / maks) * 100)}%` }} />
              </td>
              <td className="py-1.5 pl-2 text-right whitespace-nowrap tabular-nums">
                {kr(r.drift)}
                {r.driftAnslatt > 0 && <span className="ml-1 text-xs muted" title={`${kr(r.driftAnslatt)} har usikker dato`}>*</span>}
              </td>
              <td className="py-1.5 pl-2 text-right whitespace-nowrap tabular-nums">
                {kr(r.verditap)}
                {r.verditapEstimat && <span className="ml-1 text-xs muted" title="Inkluderer estimat for bil du fortsatt eier">est.</span>}
              </td>
              <td className="py-1.5 pl-2 text-right font-semibold whitespace-nowrap tabular-nums">{kr(r.totalt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs muted">
        Verditapet er fordelt jevnt over eierperioden. * = deler av driften har usikker dato (måned, år eller «i eierperioden», fordelt jevnt).
        {ufordelt > 0 && ` ${kr(ufordelt)} kunne ikke plasseres i et år fordi kjøpsdato mangler.`}
      </p>
    </div>
  );
}
