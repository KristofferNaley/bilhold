import Link from "next/link";
import type { Alvor, Punkt } from "@/lib/handlingsliste";

/** Alvor vises med ord og symbol i tillegg til farge. */
const ALVOR: Record<Alvor, { tekst: string; symbol: string; pille: string }> = {
  na: { tekst: "Haster", symbol: "▲", pille: "bg-feil-flate text-feil" },
  bor: { tekst: "Bør", symbol: "●", pille: "bg-advarsel-flate text-advarsel" },
  info: { tekst: "Info", symbol: "i", pille: "bg-kant text-tekst" },
};

export function Handlingsliste({ punkter }: { punkter: Punkt[] }) {
  return (
    <section aria-labelledby="oppmerksomhet" className="card space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 id="oppmerksomhet" className="h2">
          Trenger oppmerksomhet
        </h2>
        {punkter.length > 0 && <span className="text-xs text-dempet">{punkter.filter((p) => p.alvor !== "info").length} å følge opp</span>}
      </div>
      {punkter.length === 0 ? (
        <p className="py-4 text-sm text-dempet">Ingenting krever oppmerksomhet akkurat nå.</p>
      ) : (
        <ul className="divide-y divide-kant">
          {punkter.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <span className={`inline-flex min-w-16 shrink-0 items-center justify-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${ALVOR[p.alvor].pille}`}>
                <span aria-hidden>{ALVOR[p.alvor].symbol}</span>
                {ALVOR[p.alvor].tekst}
              </span>
              <div className="min-w-0 flex-1 basis-56">
                <div className="text-sm font-medium">{p.tittel}</div>
                <div className="text-sm text-dempet">{p.tekst}</div>
              </div>
              <Link href={p.knapp.href} className={p.alvor === "info" ? "btn" : "btn-primary"}>
                {p.knapp.tekst}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
