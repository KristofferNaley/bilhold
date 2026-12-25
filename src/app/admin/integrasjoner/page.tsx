import { krevAdmin } from "@/lib/auth";
import { svvStatus } from "@/lib/svv/nokkel";
import { tid } from "@/lib/tid";
import { Overskrift } from "../Overskrift";
import { SvvSkjema } from "../Skjemaer";

export const metadata = { title: "Integrasjoner – Bilhold" };
export const dynamic = "force-dynamic";

export default async function Integrasjoner() {
  await krevAdmin();
  const svv = await svvStatus();
  return (
    <>
      <Overskrift tittel="Integrasjoner">Nøkler til eksterne tjenester, felles for hele installasjonen.</Overskrift>
      <section className="card max-w-xl space-y-3">
        <h2 className="h2">Statens vegvesen, kjøretøyoppslag</h2>
        <p className="text-sm">
          {!svv.satt
            ? "Ingen nøkkel er lagt inn. Appen virker uten, men biler må fylles ut manuelt."
            : svv.leselig
              ? `Nøkkel lagt inn: •••• ${svv.sisteFire} (oppdatert ${tid(svv.oppdatert)})`
              : "Den lagrede nøkkelen kan ikke leses, trolig fordi APP_SECRET er byttet. Legg den inn på nytt."}
        </p>
        <p className="text-sm muted">Nøkkelen lagres kryptert og vises aldri igjen i sin helhet.</p>
        <SvvSkjema satt={svv.satt && svv.leselig} />
      </section>
    </>
  );
}
