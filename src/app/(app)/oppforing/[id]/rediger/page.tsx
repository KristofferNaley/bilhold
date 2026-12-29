import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attachment } from "@/db/schema";
import { krevBruker } from "@/lib/auth";
import { krevOppforing } from "@/lib/tilgang";
import { Tilbake } from "@/components/ui";
import { BekreftKnapp } from "@/components/knapper";
import { VedleggListe } from "@/components/Vedlegg";
import { bilvalg, tidligereVerksteder } from "@/lib/data";
import { oreTilInput } from "@/lib/skjema";
import { OppforingSkjema } from "../../OppforingSkjema";
import { slettOppforingAction } from "../../actions";

export const metadata = { title: "Rediger oppføring – Bilhold" };

export default async function RedigerOppforing({ params }: PageProps<"/oppforing/[id]/rediger">) {
  const id = Number((await params).id);
  const bruker = await krevBruker();
  const t = Number.isInteger(id) ? await krevOppforing(bruker.id, id, "skriv").catch(() => null) : null;
  if (!t) notFound();
  const e = t.entry;
  const [biler, verksteder, vedlegg] = await Promise.all([
    bilvalg(bruker.id),
    tidligereVerksteder(bruker.id),
    db.select().from(attachment).where(eq(attachment.entryId, e.id)),
  ]);

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <Tilbake href={`/biler/${e.vehicleId}`}>Tilbake til bilen</Tilbake>
        <h1 className="text-2xl font-semibold">Rediger oppføring</h1>
      </div>
      <OppforingSkjema
        biler={biler}
        verksteder={verksteder}
        start={{
          id: e.id,
          vehicle_id: e.vehicleId,
          dato: e.dato,
          km: e.km != null ? String(e.km) : "",
          kategori: e.kategori,
          belop: oreTilInput(e.belop),
          verksted: e.verksted ?? "",
          notat: e.notat ?? "",
          dato_presisjon: e.datoPresisjon,
          kilde: e.kilde ?? "",
          reparasjonstype: e.reparasjonstype,
        }}
      />
      {vedlegg.length > 0 && (
        <section className="card">
          <h2 className="h2 mb-3">Vedlegg</h2>
          <VedleggListe vedlegg={vedlegg} vehicleId={e.vehicleId} />
        </section>
      )}
      <form action={slettOppforingAction} className="card">
        <input type="hidden" name="id" value={e.id} />
        <input type="hidden" name="vehicle_id" value={e.vehicleId} />
        <BekreftKnapp sporsmal="Slette oppføringen? Den kan gjenopprettes i 30 dager, og vedleggene blir liggende på bilen.">Slett oppføring</BekreftKnapp>
      </form>
    </div>
  );
}
