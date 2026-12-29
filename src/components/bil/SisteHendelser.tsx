import Link from "next/link";
import type { Entry } from "@/db/schema";
import { datoMedPresisjon, kr } from "@/lib/format";
import { KategoriMerke } from "@/components/ui";

/** De siste hendelsene (verksted, dekk, kontroll …). Løpende utgifter vises ikke her. */
export function SisteHendelser({ entries, vedleggPerEntry, alleHref }: { entries: Entry[]; vedleggPerEntry: Map<number, number>; alleHref: string }) {
  return (
    <section className="card" aria-labelledby="siste-hendelser">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="siste-hendelser" className="h2">
          Siste hendelser
        </h2>
        <Link href={alleHref} className="lenke text-[13px]">
          Alle oppføringer →
        </Link>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm muted">Ingen hendelser ennå.</p>
      ) : (
        <ul className="divide-y divide-kant">
          {entries.map((e) => {
            const vedlegg = vedleggPerEntry.get(e.id);
            return (
              <li key={e.id}>
                <Link href={`/oppforing/${e.id}/rediger`} className="-mx-2 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-3 hover:bg-kant/40 sm:grid-cols-[7.5rem_7rem_1fr_auto]">
                  <span className="text-sm text-dempet sm:text-tekst">{datoMedPresisjon(e.dato, e.datoPresisjon)}</span>
                  <span className="order-3 sm:order-none">
                    <KategoriMerke kategori={e.kategori} reparasjonstype={e.reparasjonstype} />
                  </span>
                  <span className="order-4 col-span-2 min-w-0 truncate text-sm sm:order-none sm:col-span-1">
                    {[e.notat, e.verksted].filter(Boolean).join(" · ") || "–"}
                    {vedlegg ? ` · ${vedlegg} vedlegg` : ""}
                  </span>
                  <span className="text-right text-sm font-semibold tabular-nums">{kr(e.belop)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
