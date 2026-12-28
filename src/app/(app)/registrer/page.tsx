import Link from "next/link";
import { Ikon, KategoriIkon } from "@/components/Ikon";
import { krevBruker } from "@/lib/auth";
import { energiType } from "@/lib/calc/energi";
import { bilerTilMeny, bilvalg } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { km } from "@/lib/format";
import type { Kategori } from "@/lib/kategorier";
import { KmHurtig } from "./KmHurtig";

export const metadata = { title: "Registrer – Bilhold" };
export const dynamic = "force-dynamic";

const UTGIFTER: [Kategori, string][] = [
  ["service", "Service"],
  ["reparasjon", "Reparasjon"],
  ["eu_kontroll", "EU-kontroll"],
  ["dekk", "Dekk"],
  ["parkering", "Parkering"],
  ["annet", "Annet"],
];

const flis =
  "flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border border-kant-sterk bg-flate px-2 text-center text-sm font-medium active:bg-accent-mykt";

/** Forsiden på telefonen: km-stand og de vanligste utgiftene med ett trykk. */
export default async function Registrer({ searchParams }: PageProps<"/registrer">) {
  const sp = await searchParams;
  const bruker = await krevBruker();
  const [skrivbare, meny] = await Promise.all([bilvalg(bruker.id), bilerTilMeny(bruker.id)]);
  // Bare biler man fortsatt har. Nåværende bil først.
  const biler = meny.flatMap((m) => (m.aktiv ? skrivbare.filter((b) => b.id === m.id) : []));
  const bil = biler.find((b) => String(b.id) === sp.bil) ?? biler[0];

  if (!bil) {
    return (
      <div className="card">
        Ingen biler å registrere på.{" "}
        <Link href="/biler/ny" className="lenke">
          Legg til en bil
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <h1 className="text-2xl font-semibold">Registrer</h1>

      {biler.length > 1 && (
        <nav aria-label="Velg bil" className="flex flex-wrap gap-2">
          {biler.map((b) => (
            <Link
              key={b.id}
              href={`/registrer?bil=${b.id}`}
              replace
              aria-current={b.id === bil.id ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-full border px-4 text-sm ${b.id === bil.id ? "border-accent bg-accent-mykt font-medium" : "border-kant-sterk bg-flate"}`}
            >
              {b.modell} · {b.regnr}
            </Link>
          ))}
        </nav>
      )}

      <section className="card space-y-3">
        <h2 className="h2">Km-stand</h2>
        <p className="text-sm muted">
          {bil.merke} {bil.modell} ({bil.regnr}){bil.sisteKm != null && <> · siste {km(bil.sisteKm)}</>}
        </p>
        <KmHurtig key={bil.id} vehicleId={bil.id} idag={iDag()} />
      </section>

      <section className="space-y-2">
        <h2 className="h2">Ny utgift</h2>
        <div className="grid grid-cols-3 gap-2">
          {UTGIFTER.map(([kategori, navn]) => (
            <Link key={kategori} href={`/oppforing/ny?bil=${bil.id}&kategori=${kategori}`} className={flis}>
              <KategoriIkon kategori={kategori} storrelse={24} />
              {navn}
            </Link>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2">
        {/* Elbiler får ladeskjemaet (med kWh), andre en vanlig drivstoffutgift */}
        <Link href={energiType(bil.drivstofftype).elektrisk ? `/lading?bil=${bil.id}#ny-lading` : `/oppforing/ny?bil=${bil.id}&kategori=drivstoff`} className={flis}>
          <KategoriIkon kategori={energiType(bil.drivstofftype).elektrisk ? "lading" : "drivstoff"} storrelse={24} />
          {energiType(bil.drivstofftype).tekst}
        </Link>
        <Link href={`/biler/${bil.id}?fane=dokumenter`} className={flis}>
          <Ikon navn="kamera" storrelse={24} />
          Skann dokument
        </Link>
      </section>
    </div>
  );
}
