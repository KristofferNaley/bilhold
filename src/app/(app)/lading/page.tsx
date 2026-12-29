import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { entry } from "@/db/schema";
import { krevBruker } from "@/lib/auth";
import { bilerTilMeny, hentBil } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { energiType, sisteLading } from "@/lib/calc/energi";
import { kanSkrive } from "@/lib/roller";
import { EnergiLogg, EnergiSum } from "@/components/bil/Energi";
import { LadingSkjema } from "../biler/[id]/OkonomiSkjemaer";

export const metadata = { title: "Lading og drivstoff – Bilhold" };
export const dynamic = "force-dynamic";

export default async function LadingSide({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const bruker = await krevBruker();
  const sp = await searchParams;
  const idag = iDag();
  const biler = await bilerTilMeny(bruker.id);
  const medData = biler.length
    ? new Set((await db.selectDistinct({ id: entry.vehicleId }).from(entry).where(and(inArray(entry.vehicleId, biler.map((b) => b.id)), inArray(entry.kategori, ["lading", "drivstoff"])))).map((r) => r.id))
    : new Set<number>();
  // Biler med registrert energi, pluss de aktive (så den første ladingen kan registreres)
  const valg = biler.filter((b) => medData.has(b.id) || b.aktiv);
  const valgt = valg.find((b) => String(b.id) === sp.bil) ?? valg.find((b) => b.erAktivBil && b.aktiv) ?? valg[0];
  const d = valgt ? await hentBil(valgt.id, bruker.id, idag) : null;
  const type = energiType(d?.bil.drivstofftype ?? null);
  const kanEndre = !!d && kanSkrive(d.rolle);
  const kanRegistrere = kanEndre && !d.bil.salgsdato;
  const harData = !!d && medData.has(d.bil.id);
  const periode = typeof sp.periode === "string" ? sp.periode : undefined;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{d ? type.tekst : "Lading og drivstoff"}</h1>
      {!d || !valgt ? (
        <p className="text-sm text-dempet">Ingen biler med lading eller drivstoff ennå.</p>
      ) : (
        <>
          {valg.length > 1 && (
            <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1" aria-label="Velg bil">
              {valg.map((b) => (
                <Link
                  key={b.id}
                  href={`/lading?bil=${b.id}`}
                  aria-current={b.id === valgt.id ? "page" : undefined}
                  className={`min-h-9 shrink-0 rounded-lg border px-3 py-1.5 text-sm whitespace-nowrap ${b.id === valgt.id ? "border-accent bg-accent-mykt font-medium" : "border-kant-sterk hover:bg-kant/50"}`}
                >
                  {b.kallenavn ?? `${b.merke} ${b.modell}`} <span className="font-mono text-xs text-dempet">{b.regnr}</span>
                </Link>
              ))}
            </nav>
          )}
          {kanRegistrere && type.fossil && (
            <Link href={`/oppforing/ny?bil=${valgt.id}&kategori=drivstoff`} className="btn">Ny drivstoffutgift</Link>
          )}
          {!harData && <p className="card text-sm text-dempet">{type.elektrisk ? "Ingen lading er registrert ennå." : "Ingen drivstoffutgifter er registrert ennå."}</p>}
          <div className={`grid grid-cols-[minmax(0,1fr)] gap-5 ${harData && kanRegistrere && type.elektrisk ? "lg:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}>
            <EnergiSum bilId={valgt.id} entries={d.entries} periode={periode} />
            {kanRegistrere && type.elektrisk && (
              <section id="ny-lading" className="card scroll-mt-4 space-y-3" aria-labelledby="lading-tittel">
                <h2 id="lading-tittel" className="h2">Ny lading</h2>
                <LadingSkjema key={valgt.id} vehicleId={valgt.id} idag={idag} sist={sisteLading(d.entries)} />
              </section>
            )}
          </div>
          <EnergiLogg entries={d.entries} periode={periode} kanEndre={kanEndre} />
        </>
      )}
    </div>
  );
}
