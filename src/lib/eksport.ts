import "server-only";
/** Alt brukeren eier, som zip: data.json og de opplastede filene. */
import { createReadStream } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import { db } from "@/db";
import * as s from "@/db/schema";
import { absoluttSti, filFinnes } from "./uploads";

export async function eksportData(userId: number) {
  const [bruker] = await db
    .select({ navn: s.appUser.navn, epost: s.appUser.epost, opprettet: s.appUser.opprettet, fristDager: s.appUser.fristDager })
    .from(s.appUser)
    .where(eq(s.appUser.id, userId));
  const ider = (
    await db.select({ id: s.vehicleMember.vehicleId }).from(s.vehicleMember).where(and(eq(s.vehicleMember.userId, userId), eq(s.vehicleMember.rolle, "eier")))
  ).map((r) => r.id);
  const kandidater = await db.select().from(s.kandidat).where(eq(s.kandidat.userId, userId));
  const tom = ider.length === 0;
  const [biler, oppforinger, kmAvlesninger, vedlegg, verdivurderinger, paaminnelser, fasteKostnader, budsjetter, importer, slettedeOppforinger, forsikringsavtaler] = await Promise.all([
    tom ? [] : db.select().from(s.vehicle).where(inArray(s.vehicle.id, ider)),
    tom ? [] : db.select().from(s.entry).where(inArray(s.entry.vehicleId, ider)),
    tom ? [] : db.select().from(s.odometerReading).where(inArray(s.odometerReading.vehicleId, ider)),
    tom ? [] : db.select().from(s.attachment).where(inArray(s.attachment.vehicleId, ider)),
    tom ? [] : db.select().from(s.valuation).where(inArray(s.valuation.vehicleId, ider)),
    tom ? [] : db.select().from(s.reminder).where(inArray(s.reminder.vehicleId, ider)),
    tom ? [] : db.select().from(s.gjentakendePost).where(inArray(s.gjentakendePost.vehicleId, ider)),
    tom ? [] : db.select().from(s.budsjett).where(inArray(s.budsjett.vehicleId, ider)),
    tom ? [] : db.select().from(s.importLogg).where(inArray(s.importLogg.vehicleId, ider)),
    tom ? [] : db.select().from(s.slettetOppforing).where(inArray(s.slettetOppforing.vehicleId, ider)),
    tom ? [] : db.select().from(s.forsikringsavtale).where(inArray(s.forsikringsavtale.vehicleId, ider)),
  ]);
  return { bruker, biler, oppforinger, kmAvlesninger, vedlegg, verdivurderinger, paaminnelser, fasteKostnader, budsjetter, importer, slettedeOppforinger, forsikringsavtaler, kandidater };
}

/** Zip som strøm, så store mengder filer ikke må ligge i minnet samtidig. */
export async function eksportZip(userId: number): Promise<ReadableStream<Uint8Array>> {
  const data = await eksportData(userId);

  async function* deler(): AsyncGenerator<Uint8Array> {
    const ko: Uint8Array[] = [];
    const zip = new Zip((feil, del) => {
      if (feil) throw feil;
      ko.push(del);
    });
    const json = new ZipDeflate("data.json");
    zip.add(json);
    json.push(strToU8(JSON.stringify(data, null, 2)), true);
    yield* ko.splice(0);

    for (const v of data.vedlegg) {
      if ((await filFinnes(v.filsti)) == null) continue;
      // Bilder og PDF er allerede komprimert
      const fil = new ZipPassThrough(`filer/${v.filsti}`);
      zip.add(fil);
      for await (const bit of createReadStream(absoluttSti(v.filsti))) {
        fil.push(new Uint8Array(bit as Buffer));
        yield* ko.splice(0);
      }
      fil.push(new Uint8Array(0), true);
    }
    zip.end();
    yield* ko.splice(0);
  }

  const it = deler();
  return new ReadableStream({
    async pull(c) {
      const { value, done } = await it.next();
      if (done) c.close();
      else c.enqueue(value);
    },
    async cancel() {
      await it.return(undefined);
    },
  });
}
