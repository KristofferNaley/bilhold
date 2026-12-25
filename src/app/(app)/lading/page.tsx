import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { entry } from "@/db/schema";
import { krevBruker } from "@/lib/auth";
import { bilerTilMeny, hentBil } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { energiType } from "@/lib/calc/energi";
import { kanSkrive } from "@/lib/roller";
import { EnergiFane } from "@/components/bil/EnergiFane";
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

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Lading og drivstoff</h1>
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
          <EnergiFane key={valgt.id} bilId={valgt.id} entries={d.entries} avlesninger={d.avlesninger} idag={idag} drivstofftype={d.bil.drivstofftype} periode={typeof sp.periode === "string" ? sp.periode : undefined} />
          {kanSkrive(d.rolle) && !d.bil.salgsdato && energiType(d.bil.drivstofftype).elektrisk && (
            <section id="ny-lading" className="card scroll-mt-4 space-y-3" aria-labelledby="lading-tittel">
              <h2 id="lading-tittel" className="h2">Registrer lading</h2>
              <LadingSkjema key={valgt.id} vehicleId={valgt.id} idag={idag} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
