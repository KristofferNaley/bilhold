import { BekreftKnapp } from "@/components/knapper";
import { dato, km } from "@/lib/format";
import { dagerMellom } from "@/lib/dato";
import { slettKmAvlesning } from "@/app/(app)/biler/[id]/actions";

interface Avl {
  id: number;
  dato: string;
  km: number;
  kilde: "manuell" | "oppforing" | "dokument";
}

/** Avlesninger med differanse mot forrige avlesning (km og dager). Nyeste først. */
export function KmTabell({ avlesninger, vehicleId, skriv }: { avlesninger: Avl[]; vehicleId: number; skriv: boolean }) {
  const stigende = [...avlesninger].sort((a, b) => (a.dato === b.dato ? a.km - b.km : a.dato < b.dato ? -1 : 1));
  const rader = stigende
    .map((a, i) => {
      const f = stigende[i - 1];
      return { ...a, diff: f ? a.km - f.km : null, dager: f ? dagerMellom(f.dato, a.dato) : null };
    })
    .reverse();
  if (rader.length === 0) return <p className="text-sm text-dempet">Ingen avlesninger ennå.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Km-avlesninger</caption>
        <thead>
          <tr className="border-b border-kant text-left text-xs text-dempet">
            <th scope="col" className="py-2 pr-3 font-medium">Dato</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Km-stand</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Differanse</th>
            <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">Kilde</th>
            <th scope="col" className="py-2"><span className="sr-only">Handling</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-kant">
          {rader.map((r) => (
            <tr key={r.id}>
              <td className="py-2 pr-3 whitespace-nowrap">{dato(r.dato)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{km(r.km)}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-dempet">
                {r.diff == null ? "–" : `+${km(r.diff)}`}
                {r.dager != null && r.dager > 0 && <span className="block text-xs">{r.dager} dager</span>}
              </td>
              <td className="hidden py-2 pr-3 text-xs text-dempet sm:table-cell">{r.kilde === "oppforing" ? "fra oppføring" : r.kilde === "dokument" ? "fra dokument" : "manuell"}</td>
              <td className="py-2 text-right">
                {skriv && r.kilde === "manuell" && (
                  <form action={slettKmAvlesning}>
                    <input type="hidden" name="vehicle_id" value={vehicleId} />
                    <input type="hidden" name="id" value={r.id} />
                    <BekreftKnapp sporsmal="Slette avlesningen?" className="text-xs text-feil hover:underline">
                      Slett
                    </BekreftKnapp>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
