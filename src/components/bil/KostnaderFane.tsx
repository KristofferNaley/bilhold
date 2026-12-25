import Link from "next/link";
import { KategoriIkon } from "@/components/Ikon";
import { KategoriMerke } from "@/components/ui";
import { KATEGORI_GRUPPE, type Kategori } from "@/lib/kategorier";
import { KATEGORI_NAVN, datoMedPresisjon, km, kr } from "@/lib/format";
import { maanedsRader, type KostnadRad } from "@/lib/kostnader";
import type { Entry } from "@/db/schema";

export const KOSTNAD_FILTER = ["hendelser", "lopende", "lading", "alle"] as const;
export type KostnadFilter = (typeof KOSTNAD_FILTER)[number];
export const lesKostnadFilter = (v: unknown): KostnadFilter => (KOSTNAD_FILTER.some((f) => f === v) ? (v as KostnadFilter) : "hendelser");

const FILTER_TEKST: Record<KostnadFilter, string> = { hendelser: "Hendelser", lopende: "Løpende", lading: "Lading", alle: "Alle" };
const MND = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];
const maanedNavn = (m: string) => `${MND[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const STED = { hjemme: "hjemme", jobb: "jobb", offentlig: "offentlig" } as const;
const enhet = (k: Kategori, n: number) => (k === "bompenger" ? (n === 1 ? "passering" : "passeringer") : n === 1 ? "oppføring" : "oppføringer");

const tilRad = (e: Entry): KostnadRad => ({ id: e.id, vehicleId: e.vehicleId, kategori: e.kategori, dato: e.dato, datoPresisjon: e.datoPresisjon, belop: e.belop, verksted: e.verksted, notat: e.notat, kilde: e.kilde });

function Hendelsesrad({ e, vedlegg }: { e: Entry; vedlegg: number }) {
  return (
    <li>
      <Link href={`/oppforing/${e.id}/rediger`} className="-mx-2 flex gap-3 rounded-lg px-2 py-2.5 hover:bg-kant/50">
        <span className="mt-0.5 text-dempet"><KategoriIkon kategori={e.kategori} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate font-medium">{KATEGORI_NAVN[e.kategori]}</span>
            <span className="font-semibold whitespace-nowrap tabular-nums">{kr(e.belop)}</span>
          </div>
          <div className="text-sm text-dempet">
            {datoMedPresisjon(e.dato, e.datoPresisjon)}
            {e.datoPresisjon !== "dag" && <span className="ml-1 rounded bg-kant px-1 text-[10px]">anslått dato</span>}
            {e.km != null && ` · ${km(e.km)}`}
            {e.verksted && ` · ${e.verksted}`}
            {e.kwh != null && ` · ${e.kwh.toLocaleString("nb-NO")} kWh${e.ladested ? ` ${STED[e.ladested]}` : ""}`}
            {vedlegg > 0 && ` · ${vedlegg} vedlegg`}
          </div>
          {e.notat && <div className="truncate text-sm">{e.notat}</div>}
        </div>
      </Link>
    </li>
  );
}

/** Kostnader-fanen på bilsiden. Løpende vises som én rad per måned og kategori, aldri som enkeltpasseringer. */
export function KostnaderFane({ bilId, entries, filter, vedleggPerEntry }: { bilId: number; entries: Entry[]; filter: KostnadFilter; vedleggPerEntry: Map<number, number> }) {
  const hendelser = entries.filter((e) => KATEGORI_GRUPPE[e.kategori] === "hendelse");
  const lopende = entries.filter((e) => KATEGORI_GRUPPE[e.kategori] === "lopende");
  const lading = entries.filter((e) => e.kategori === "lading");
  const maaneder = maanedsRader(lopende.map(tilRad));
  const sum = (r: { belop: number }[]) => r.reduce((a, x) => a + x.belop, 0);
  const tall: Record<KostnadFilter, { belop: number; antall: number }> = {
    hendelser: { belop: sum(hendelser), antall: hendelser.length },
    lopende: { belop: sum(lopende), antall: lopende.length },
    lading: { belop: sum(lading), antall: lading.length },
    alle: { belop: sum(entries), antall: entries.length },
  };

  const lopendeRader = (
    <ul className="divide-y divide-kant">
      {maaneder.rader.map((m) => (
        <li key={`${m.maaned}-${m.kategori}`} className="flex items-center gap-3 py-2.5">
          <span className="text-dempet"><KategoriIkon kategori={m.kategori} /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium capitalize">{maanedNavn(m.maaned)}</span>
              <KategoriMerke kategori={m.kategori} />
            </div>
            <div className="text-sm text-dempet">
              {m.antall} {enhet(m.kategori, m.antall)}
              {!m.harEksaktDato && " · dato anslått"}
            </div>
          </div>
          <span className="font-semibold whitespace-nowrap tabular-nums text-lopende">{kr(m.belop)}</span>
        </li>
      ))}
      {maaneder.utenMaaned.length > 0 && (
        <li className="py-2.5 text-sm text-dempet">
          {maaneder.utenMaaned.length} oppføringer ({kr(sum(maaneder.utenMaaned))}) har bare år eller eierperiode som dato og kan ikke plasseres i en måned.{" "}
          <Link href={`/kostnader?bil=${bilId}&fane=lopende&periode=alle`} className="lenke">Se i Kostnader</Link>
        </li>
      )}
    </ul>
  );
  const hendelsesRader = (liste: Entry[]) => (
    <ul className="divide-y divide-kant">
      {liste.map((e) => (
        <Hendelsesrad key={e.id} e={e} vedlegg={vedleggPerEntry.get(e.id) ?? 0} />
      ))}
    </ul>
  );

  return (
    <section className="card space-y-3" aria-labelledby="kostnader-tittel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="kostnader-tittel" className="h2">Kostnader</h2>
        <span className="text-sm text-dempet tabular-nums">
          {tall[filter].antall} oppføringer · {kr(tall[filter].belop)}
        </span>
      </div>
      <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Filtrer kostnader">
        {KOSTNAD_FILTER.map((f) => (
          <Link
            key={f}
            href={`/biler/${bilId}?fane=kostnader${f === "hendelser" ? "" : `&filter=${f}`}`}
            scroll={false}
            aria-current={filter === f ? "page" : undefined}
            className={`min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${filter === f ? "border-accent bg-accent text-accent-tekst" : "border-kant-sterk hover:bg-kant/50"}`}
          >
            {FILTER_TEKST[f]}
          </Link>
        ))}
      </nav>

      {filter === "hendelser" && (hendelser.length ? hendelsesRader(hendelser) : <p className="text-sm text-dempet">Ingen hendelser.</p>)}
      {filter === "lopende" && (maaneder.rader.length || maaneder.utenMaaned.length ? lopendeRader : <p className="text-sm text-dempet">Ingen løpende kostnader.</p>)}
      {filter === "lading" && (
        <>
          <p className="text-sm">
            <Link href={`/lading?bil=${bilId}`} className="lenke">Se forbruk og analyse</Link>
          </p>
          {lading.length ? hendelsesRader(lading) : <p className="text-sm text-dempet">Ingen lading registrert.</p>}
        </>
      )}
      {filter === "alle" &&
        (entries.length === 0 ? (
          <p className="text-sm text-dempet">Ingen kostnader.</p>
        ) : (
          <div className="space-y-4">
            {hendelser.length > 0 && (
              <div>
                <h3 className="mb-1 text-sm font-medium text-dempet">Hendelser</h3>
                {hendelsesRader(hendelser)}
              </div>
            )}
            {(maaneder.rader.length > 0 || maaneder.utenMaaned.length > 0) && (
              <div>
                <h3 className="mb-1 text-sm font-medium text-dempet">Løpende (per måned)</h3>
                {lopendeRader}
              </div>
            )}
          </div>
        ))}
    </section>
  );
}
