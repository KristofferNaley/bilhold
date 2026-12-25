import Link from "next/link";
import { Tilbake } from "@/components/ui";
import { bilvalg, tidligereVerksteder } from "@/lib/data";
import { krevBruker } from "@/lib/auth";
import { iDag } from "@/lib/dato";
import { KATEGORIER } from "@/lib/kategorier";
import { OppforingSkjema } from "../OppforingSkjema";

export const metadata = { title: "Ny utgift – Bilhold" };

export default async function NyOppforing({ searchParams }: PageProps<"/oppforing/ny">) {
  const sp = await searchParams;
  const bruker = await krevBruker();
  const [biler, verksteder] = await Promise.all([bilvalg(bruker.id), tidligereVerksteder(bruker.id)]);
  const valgt = Number(sp.bil);
  const kategori = KATEGORIER.find((k) => k === sp.kategori) ?? "";
  // Standard: bil fra lenken, ellers nåværende bil (aktiv med nyest kjøpsdato)
  const vehicleId = biler.find((b) => b.id === valgt)?.id ?? biler.find((b) => b.aktiv)?.id ?? null;

  if (biler.length === 0) {
    return (
      <div className="card">
        Du har ingen biler ennå.{" "}
        <Link href="/biler/ny" className="lenke">
          Legg til en bil
        </Link>{" "}
        først.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl">
      <Tilbake href={vehicleId ? `/biler/${vehicleId}` : "/"}>Tilbake</Tilbake>
      <h1 className="mb-4 text-2xl font-semibold">Ny utgift</h1>
      <OppforingSkjema
        biler={biler}
        verksteder={verksteder}
        start={{ vehicle_id: vehicleId, dato: iDag(), km: "", kategori, belop: "", verksted: "", notat: "" }}
      />
    </div>
  );
}
