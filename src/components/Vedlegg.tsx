import { Ikon } from "@/components/Ikon";
import type { Attachment } from "@/db/schema";
import { dato } from "@/lib/format";
import { BekreftKnapp } from "./knapper";
import { settHovedbilde, slettVedlegg } from "@/app/(app)/biler/[id]/actions";

/** Rutenett med bilder og PDF-er. Klikk åpner originalen i ny fane. */
export function VedleggListe({
  vedlegg,
  vehicleId,
  hovedbildeId,
  visHovedbildeValg = false,
}: {
  vedlegg: Attachment[];
  vehicleId: number;
  hovedbildeId?: number | null;
  visHovedbildeValg?: boolean;
}) {
  if (vedlegg.length === 0) return <p className="text-sm muted">Ingen ennå.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {vedlegg.map((a) => (
        <li key={a.id} className="overflow-hidden rounded-lg border border-kant">
          <a href={`/api/filer/${a.id}`} target="_blank" rel="noopener" className="block">
            {a.type === "bilde" && a.thumbFilsti ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/filer/${a.id}?thumb=1`} alt={a.originalnavn} loading="lazy" className="aspect-[4/3] w-full object-cover" />
            ) : (
              <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 bg-kant text-dempet">
                <Ikon navn={a.type === "pdf" ? "dokumenter" : "bilde"} storrelse={32} />
                <span className="text-xs uppercase">{a.type === "pdf" ? "PDF" : a.mime.split("/")[1]}</span>
              </div>
            )}
          </a>
          <div className="space-y-1 p-2 text-xs">
            <div className="truncate font-medium" title={a.originalnavn}>
              {a.originalnavn}
            </div>
            <div className="muted">{dato(a.opprettet.toISOString().slice(0, 10))}</div>
            <div className="flex flex-wrap items-center gap-1 pt-1">
              {visHovedbildeValg && a.type === "bilde" && (
                hovedbildeId === a.id ? (
                  <span className="rounded bg-accent-mykt px-1.5 py-0.5 text-accent-lenke">Hovedbilde</span>
                ) : (
                  <form action={settHovedbilde}>
                    <input type="hidden" name="vehicle_id" value={vehicleId} />
                    <input type="hidden" name="attachment_id" value={a.id} />
                    <button className="rounded border border-kant-sterk px-1.5 py-0.5 hover:bg-kant/50">Gjør til hovedbilde</button>
                  </form>
                )
              )}
              <form action={slettVedlegg} className="ml-auto">
                <input type="hidden" name="vehicle_id" value={vehicleId} />
                <input type="hidden" name="attachment_id" value={a.id} />
                <BekreftKnapp sporsmal={`Slette «${a.originalnavn}»?`} className="rounded px-1.5 py-0.5 text-feil hover:bg-feil-flate">
                  Slett
                </BekreftKnapp>
              </form>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
