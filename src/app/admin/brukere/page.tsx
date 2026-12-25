import { BekreftKnapp } from "@/components/knapper";
import { krevAdmin } from "@/lib/auth";
import { aktiveInvitasjoner, alleBrukere } from "@/lib/brukere";
import { tid } from "@/lib/tid";
import { slettInvitasjon } from "../actions";
import { Overskrift } from "../Overskrift";
import { AktivKnapp, InvitasjonSkjema, SlettBrukerKnapp } from "../Skjemaer";

export const metadata = { title: "Brukere – Bilhold" };
export const dynamic = "force-dynamic";

export default async function Brukere() {
  const admin = await krevAdmin();
  const [brukere, invitasjoner] = await Promise.all([alleBrukere(), aktiveInvitasjoner()]);
  return (
    <>
      <Overskrift tittel="Brukere">Hver bruker ser bare sine egne biler. Nye brukere kommer inn via en invitasjonslenke.</Overskrift>
      <section className="card">
        <ul className="divide-y divide-kant">
          {brukere.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="font-medium">{b.navn}</div>
                <div className="text-xs muted">
                  {b.epost} · {b.erAdmin ? "Administrator" : "Bruker"} · {b.biler} {b.biler === 1 ? "bil" : "biler"} · sist innlogget {tid(b.sistInnlogget)}
                </div>
                <div className={`text-xs font-semibold ${b.aktiv ? "text-ok" : "text-feil"}`}>{b.aktiv ? "✓ Aktiv" : "✕ Deaktivert"}</div>
              </div>
              {b.id !== admin.id && (
                <div className="flex items-start gap-2">
                  <AktivKnapp id={b.id} aktiv={b.aktiv} />
                  <SlettBrukerKnapp id={b.id} navn={b.navn} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Invitasjoner</h2>
        <InvitasjonSkjema />
        {invitasjoner.length === 0 ? (
          <p className="text-sm muted">Ingen ubrukte invitasjoner.</p>
        ) : (
          <ul className="divide-y divide-kant text-sm">
            {invitasjoner.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {i.notat ?? "Uten navn"} <span className="text-xs muted">· utløper {tid(i.utloper)}</span>
                </span>
                <form action={slettInvitasjon}>
                  <input type="hidden" name="id" value={i.id} />
                  <BekreftKnapp sporsmal="Trekke tilbake invitasjonen? Lenken slutter å virke.">Trekk tilbake</BekreftKnapp>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
