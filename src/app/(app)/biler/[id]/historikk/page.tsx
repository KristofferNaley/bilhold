import Link from "next/link";
import { notFound } from "next/navigation";
import { krevBruker } from "@/lib/auth";
import { hentBil } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { historikkFilnavn, historikkModell } from "@/lib/historikk-modell";
import { HistorikkEksport } from "./HistorikkEksport";

export const dynamic = "force-dynamic";
export const metadata = { title: "Historikk – Bilhold" };

/**
 * Historikk for én bil, og valg av hva som skal med i PDF-en: beløp av/på og hvert vedlegg for seg.
 * PDF-en lages i /api/historikk/[id]. ?belop=0 åpner siden med beløp skjult. Løpende kostnader tas ikke med.
 */
export default async function Historikk({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const bruker = await krevBruker();
  const idag = iDag();
  const d = await hentBil(id, bruker.id, idag);
  if (!d) notFound();
  const { bil } = d;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/biler/${bil.id}`} className="text-sm text-dempet hover:underline">← Tilbake til bilen</Link>
      <header className="flex gap-4">
        {bil.hovedbildeId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/filer/${bil.hovedbildeId}?thumb=1`}
            alt=""
            className="aspect-[4/3] w-32 shrink-0 rounded-lg object-cover sm:w-48"
            style={{ objectPosition: `${bil.hovedbildeFokusX}% ${bil.hovedbildeFokusY}%` }}
          />
        )}
        <div className="min-w-0">
          <p className="text-sm text-dempet">Historikk</p>
          <h1 className="text-2xl font-bold">{bil.merke} {bil.modell}</h1>
          <p className="tracking-wider">{bil.regnr}</p>
        </div>
      </header>
      <HistorikkEksport modell={historikkModell({ ...d, avlesninger: d.kmPunkter, naaKm: d.okonomi.naaKm }, idag)} filnavn={historikkFilnavn(bil.regnr, idag)} belopFraStart={(await searchParams).belop !== "0"} />
    </div>
  );
}
