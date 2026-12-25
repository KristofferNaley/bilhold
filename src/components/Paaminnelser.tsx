import type { Forfall } from "@/lib/reminders";
import { dato, km, paaminnelseNavn } from "@/lib/format";
import { StatusMerke } from "./ui";

/** "om 16 dager", "for 3 dager siden" */
export function dagerTekst(d: number): string {
  if (d === 0) return "i dag";
  if (d > 0) return d === 1 ? "i morgen" : `om ${d} dager`;
  return d === -1 ? "i går" : `for ${-d} dager siden`;
}

export function kmTekst(k: number): string {
  return k >= 0 ? `${km(k)} igjen` : `${km(-k)} over`;
}

export function ForfallLinje({ type, forfall }: { type: string; forfall: Forfall }) {
  const deler: string[] = [];
  if (forfall.nesteDato) deler.push(`${dato(forfall.nesteDato)} (${dagerTekst(forfall.gjenstaarDager!)})`);
  if (forfall.nesteKm != null) deler.push(forfall.gjenstaarKm != null ? `ved ${km(forfall.nesteKm)} – ${kmTekst(forfall.gjenstaarKm)}` : `ved ${km(forfall.nesteKm)}`);
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="font-medium">{paaminnelseNavn(type)}</div>
        <div className="text-sm muted">{deler.length ? deler.join(" · ") : "Mangler sist utført – kan ikke beregne"}</div>
      </div>
      <StatusMerke status={forfall.status} />
    </div>
  );
}
