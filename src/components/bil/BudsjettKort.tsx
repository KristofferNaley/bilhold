import { BekreftKnapp } from "@/components/knapper";
import { budsjettBruk } from "@/lib/budsjett";
import { KATEGORI_GRUPPE } from "@/lib/kategorier";
import { kr } from "@/lib/format";
import type { Entry } from "@/db/schema";
import { fjernBudsjett } from "@/app/(app)/biler/[id]/okonomi-actions";
import { BudsjettSkjema } from "@/app/(app)/biler/[id]/OkonomiSkjemaer";

const NAVN = { samlet: "Samlet", hendelse: "Hendelser", lopende: "Løpende" } as const;

export function BudsjettKort({
  bilId,
  idag,
  entries,
  budsjetter,
  skriv,
}: {
  bilId: number;
  idag: string;
  entries: Entry[];
  budsjetter: { id: number; aar: number; type: "hendelse" | "lopende" | null; belop: number }[];
  skriv: boolean;
}) {
  const aar = Number(idag.slice(0, 4));
  const bruktIAar = (type: "hendelse" | "lopende" | null, a: number) =>
    entries.filter((e) => e.dato.startsWith(`${a}-`) && e.dato <= idag && (type === null || KATEGORI_GRUPPE[e.kategori] === type)).reduce((s, e) => s + e.belop, 0);
  return (
    <section id="budsjett" className="card scroll-mt-4 space-y-3" aria-labelledby="budsjett-tittel">
      <h2 id="budsjett-tittel" className="h2">Budsjett</h2>
      {budsjetter.length === 0 ? (
        <p className="text-sm text-dempet">Ingen budsjett satt. Du får varsel i Garasjen ved 80 % og 100 % brukt.</p>
      ) : (
        <ul className="space-y-3">
          {budsjetter.map((b) => {
            const bruk = budsjettBruk(bruktIAar(b.type, b.aar), b.belop);
            return (
              <li key={b.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{b.aar} · {NAVN[b.type ?? "samlet"]}</span>
                  <span className="tabular-nums text-dempet">
                    {kr(bruk?.brukt ?? 0)} av {kr(b.belop)}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-kant" role="progressbar" aria-label={`Brukt av budsjett ${b.aar}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((bruk?.andel ?? 0) * 100))}>
                  <div className={`h-full rounded-full ${bruk?.nivaa === "over" ? "bg-feil" : bruk?.nivaa === "naer" ? "bg-advarsel" : "bg-accent"}`} style={{ width: `${Math.min(100, (bruk?.andel ?? 0) * 100)}%` }} />
                </div>
                {skriv && (
                  <form action={fjernBudsjett} className="text-right">
                    <input type="hidden" name="vehicle_id" value={bilId} />
                    <input type="hidden" name="aar" value={b.aar} />
                    <input type="hidden" name="type" value={b.type ?? ""} />
                    <BekreftKnapp sporsmal="Fjerne dette budsjettet?" className="text-xs text-feil hover:underline">Fjern</BekreftKnapp>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {skriv && <BudsjettSkjema vehicleId={bilId} aar={aar} />}
    </section>
  );
}
