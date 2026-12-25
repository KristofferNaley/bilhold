"use client";
import { useActionState, useState } from "react";
import { Skjema, Send } from "@/components/Skjema";
import { lagreSvvNokkelAction, nyInvitasjon, settBrukerAktiv, slettBrukerAction, testSvvAction } from "./actions";

export function InvitasjonSkjema() {
  const [state, action, pending] = useActionState(nyInvitasjon, null);
  const [kopiert, setKopiert] = useState(false);
  return (
    <div className="space-y-3">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <label className="block min-w-48 flex-1">
          <span className="label">Hvem er den til? (valgfritt)</span>
          <input name="notat" className="input" placeholder="F.eks. Ola" />
        </label>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Lager …" : "Lag invitasjonslenke"}
        </button>
      </form>
      {state?.lenke && (
        <div className="space-y-2 rounded-lg border border-ok/40 bg-ok-flate p-3 text-sm">
          <p>{state.ok}</p>
          <div className="flex gap-2">
            <input readOnly value={state.lenke} className="input font-mono text-xs" onFocus={(e) => e.target.select()} />
            <button
              type="button"
              className="btn shrink-0"
              onClick={async () => {
                await navigator.clipboard.writeText(state.lenke!);
                setKopiert(true);
              }}
            >
              {kopiert ? "Kopiert" : "Kopier"}
            </button>
          </div>
          <p className="text-xs muted">Gyldig i 7 dager og kan brukes én gang.</p>
        </div>
      )}
    </div>
  );
}

export function AktivKnapp({ id, aktiv }: { id: number; aktiv: boolean }) {
  const [state, action, pending] = useActionState(settBrukerAktiv, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (aktiv && !confirm("Deaktivere brukeren? Brukeren logges ut og mister tilgang til Claude-tilkoblinger.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="aktiv" value={aktiv ? "0" : "1"} />
      <button className={aktiv ? "btn-danger" : "btn"} disabled={pending}>
        {aktiv ? "Deaktiver" : "Aktiver"}
      </button>
      {state?.feil && <p className="mt-1 text-xs text-feil">{state.feil}</p>}
    </form>
  );
}

export function SlettBrukerKnapp({ id, navn }: { id: number; navn: string }) {
  const [state, action, pending] = useActionState(slettBrukerAction, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Slette ${navn} for godt? Alle bilene, oppføringene og filene deres fjernes og kan ikke hentes tilbake. Be brukeren laste ned dataene sine først.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button className="btn-danger" disabled={pending}>
        {pending ? "Sletter …" : "Slett"}
      </button>
      {state?.feil && <p className="mt-1 text-xs text-feil">{state.feil}</p>}
    </form>
  );
}

export function SvvSkjema({ satt }: { satt: boolean }) {
  const [test, testAction, tester] = useActionState(testSvvAction, null);
  return (
    <div className="space-y-3">
      <Skjema action={lagreSvvNokkelAction} className="flex flex-wrap items-end gap-2">
        <label className="block min-w-48 flex-1">
          <span className="label">{satt ? "Erstatt nøkkelen" : "API-nøkkel"}</span>
          <input name="svv_nokkel" type="password" required className="input font-mono" autoComplete="off" />
        </label>
        <Send className="btn-primary">Lagre</Send>
      </Skjema>
      {satt && (
        <form action={testAction} className="space-y-2">
          <button className="btn" disabled={tester}>
            {tester ? "Tester …" : "Test tilkobling"}
          </button>
          {test?.feil && <p className="text-sm text-feil">{test.feil}</p>}
          {test?.ok && <p className="text-sm text-ok">{test.ok}</p>}
        </form>
      )}
    </div>
  );
}
