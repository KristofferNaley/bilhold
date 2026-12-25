import type { KmEstimat } from "@/lib/calc/kmPerAar";
import { forsikringsgrense } from "@/lib/calc/kmPerAar";
import { dato, km } from "@/lib/format";
import { Nokkeltall } from "./ui";

const grunnlagTekst = (e: KmEstimat) =>
  `${e.grunnlag === "siste_12_mnd" ? "Siste 12 mnd" : "Hele perioden"}: ${km(e.km)} fra ${dato(e.fraDato)} til ${dato(e.tilDato)}`;

/** Estimert km per år, med forslag til kjørelengde på forsikringen. */
export function Kjorelengde({ estimat, hele, aktiv }: { estimat: KmEstimat | null; hele: KmEstimat | null; aktiv: boolean }) {
  if (!estimat) {
    return (
      <section className="card space-y-1">
        <h2 className="h2">Kjørelengde</h2>
        <p className="text-sm muted">
          For lite data til et estimat. Registrer km-stand (nederst på siden) eller legg km på oppføringene. Det trengs avlesninger som
          spenner over minst 30 dager.
        </p>
      </section>
    );
  }
  const f = forsikringsgrense(estimat.kmPerAar);
  // Snittet for hele perioden er bare nytt hvis estimatet bygger på de siste 12 månedene
  const visHele = aktiv && hele != null && estimat.grunnlag === "siste_12_mnd";
  return (
    <section className="card space-y-3">
      <h2 className="h2">Kjørelengde</h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Nokkeltall label={aktiv ? "Estimert km per år" : "Snitt km per år"} hint={grunnlagTekst(estimat)}>
          {km(estimat.kmPerAar)}
        </Nokkeltall>
        {visHele && hele && (
          <Nokkeltall label="Snitt hele eierperioden" hint={`${km(hele.km)} totalt`}>
            {km(hele.kmPerAar)}
          </Nokkeltall>
        )}
        {aktiv && (
          <Nokkeltall
            label="Forsikring"
            hint={
              f.grense == null
                ? "Over vanlige grenser – sjekk med selskapet"
                : f.naerGrensen && f.nesteGrense
                  ? `Nær grensen – vurder ${km(f.nesteGrense)}`
                  : "Minste vanlige grense som dekker estimatet"
            }
          >
            {f.grense ? km(f.grense) : "–"}
          </Nokkeltall>
        )}
      </div>
    </section>
  );
}
