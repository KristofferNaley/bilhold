import Link from "next/link";
import { BekreftKnapp } from "@/components/knapper";
import { dato, km } from "@/lib/format";
import { dagerMellom } from "@/lib/dato";
import type { BilKilde, LagretKilde } from "@/lib/calc/bilavlesninger";
import { slettKmAvlesning } from "@/app/(app)/biler/[id]/actions";

interface Avl {
  /** null når km kommer fra bilen (kjøp, salg eller vraking) */
  id: number | null;
  dato: string;
  km: number;
  kilde: LagretKilde | BilKilde;
  anslag: boolean;
}

const KILDE: Record<Avl["kilde"], string> = {
  manuell: "manuell",
  oppforing: "fra oppføring",
  dokument: "fra dokument",
  kjop: "kjøpskontrakt",
  salg: "salgskontrakt",
  vraking: "vraking",
};
const kildeTekst = (a: Avl) => `${KILDE[a.kilde]}${a.anslag ? " (anslag)" : ""}`;

/** Avlesninger med differanse mot forrige avlesning (km og dager). Nyeste først. */
export function KmTabell({ avlesninger, vehicleId, skriv, endreHref }: { avlesninger: Avl[]; vehicleId: number; skriv: boolean; endreHref: string }) {
  const stigende = [...avlesninger].sort((a, b) => (a.dato === b.dato ? a.km - b.km : a.dato < b.dato ? -1 : 1));
  const rader = stigende
    .map((a, i) => {
      const f = stigende[i - 1];
      return { ...a, diffAnslag: a.anslag || !!f?.anslag, diff: f ? a.km - f.km : null, dager: f ? dagerMellom(f.dato, a.dato) : null };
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
            <tr key={r.id ?? r.kilde}>
              <td className="py-2 pr-3 whitespace-nowrap">
                {dato(r.dato)}
                <span className="block text-xs text-dempet sm:hidden">{kildeTekst(r)}</span>
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.anslag && "≈ "}{km(r.km)}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-dempet">
                {r.diff == null ? "–" : `${r.diffAnslag ? "≈ " : ""}${r.diff < 0 ? "" : "+"}${km(r.diff)}`}
                {r.dager != null && r.dager > 0 && <span className="block text-xs">{r.dager} dager</span>}
              </td>
              <td className="hidden py-2 pr-3 text-xs text-dempet sm:table-cell">{kildeTekst(r)}</td>
              <td className="py-2 text-right">
                {skriv && r.id == null && (
                  <Link href={endreHref} scroll={false} className="lenke text-xs">
                    Endre<span className="sr-only"> km for {KILDE[r.kilde]}</span>
                  </Link>
                )}
                {skriv && r.id != null && r.kilde === "manuell" && (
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
