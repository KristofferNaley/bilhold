import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { attachment, entry, forsikringsavtale, vehicleMember } from "@/db/schema";
import { krevBruker } from "@/lib/auth";
import { bilerTilMeny, tidligereVerksteder } from "@/lib/data";
import { DokumentGalleri, } from "@/components/DokumentGalleri";
import { sorterDokumenter, tilDokumentRad } from "@/lib/dokumentrad";
import { kanSkrive } from "@/lib/roller";

export const metadata = { title: "Dokumenter – Bilhold" };
export const dynamic = "force-dynamic";

export default async function DokumenterSide() {
  const bruker = await krevBruker();
  const biler = await bilerTilMeny(bruker.id);
  const ider = biler.map((b) => b.id);
  const vedlegg = ider.length ? await db.select().from(attachment).where(inArray(attachment.vehicleId, ider)).orderBy(desc(attachment.opprettet)) : [];
  const dokumenter = vedlegg.filter((a) => a.type === "pdf" || a.dokumenttype != null || a.entryId != null || a.forsikringsavtaleId != null);
  const entryIder = [...new Set(dokumenter.map((a) => a.entryId).filter((x): x is number => x != null))];
  const entries = entryIder.length ? await db.select().from(entry).where(inArray(entry.id, entryIder)) : [];
  const avtaler = dokumenter.some((a) => a.forsikringsavtaleId) ? await db.select().from(forsikringsavtale).where(inArray(forsikringsavtale.vehicleId, ider)) : [];
  const perEntry = new Map(entries.map((e) => [e.id, e]));
  const regnr = new Map(biler.map((b) => [b.id, b.regnr]));
  const bilNavn = new Map(biler.map((b) => [b.id, { navn: b.kallenavn ?? `${b.merke} ${b.modell}`, href: `/biler/${b.id}?fane=dokumenter` }]));
  const medlem = ider.length ? await db.select({ vehicleId: vehicleMember.vehicleId, rolle: vehicleMember.rolle }).from(vehicleMember).where(and(eq(vehicleMember.userId, bruker.id), inArray(vehicleMember.vehicleId, ider))) : [];
  const skrivbar = new Set(medlem.filter((m) => kanSkrive(m.rolle)).map((m) => m.vehicleId));
  const rader = sorterDokumenter(
    dokumenter.map((a) => tilDokumentRad(a, { regnr: regnr.get(a.vehicleId) ?? "", entry: a.entryId ? perEntry.get(a.entryId) : undefined, avtale: avtaler.find((x) => x.id === a.forsikringsavtaleId), bil: bilNavn.get(a.vehicleId) ?? null, kanRedigere: skrivbar.has(a.vehicleId) })),
  );
  const leverandorer = await tidligereVerksteder(bruker.id);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Dokumenter</h1>
      <section className="card space-y-3">
        <p className="text-sm text-dempet">Alle dokumenter på tvers av bilene dine. Trykk på en rad for å lese dokumentet, endre opplysningene eller laste det ned. Last opp nye på bilens dokumentfane.</p>
        <DokumentGalleri dokumenter={rader} leverandorer={leverandorer} />
      </section>
    </div>
  );
}
