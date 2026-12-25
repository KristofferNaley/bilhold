"use client";
import { useActionState } from "react";
import { registrer } from "./actions";

export function RegistrerSkjema({ token }: { token: string }) {
  const [state, action, pending] = useActionState(registrer, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <label className="block">
        <span className="label">Navn</span>
        <input name="navn" required autoFocus autoComplete="name" defaultValue={state?.verdier?.navn} className="input" />
      </label>
      <label className="block">
        <span className="label">E-post</span>
        <input
          name="epost"
          type="email"
          required
          autoComplete="email"
          autoCapitalize="none"
          defaultValue={state?.verdier?.epost}
          className="input"
        />
      </label>
      <label className="block">
        <span className="label">Passord</span>
        <input name="passord" type="password" required minLength={10} autoComplete="new-password" className="input" />
        <span className="hint">Minst 10 tegn.</span>
      </label>
      <label className="block">
        <span className="label">Gjenta passord</span>
        <input name="gjenta" type="password" required minLength={10} autoComplete="new-password" className="input" />
      </label>
      {state?.feil && <p className="text-sm text-feil">{state.feil}</p>}
      <button className="btn-primary w-full py-3" disabled={pending}>
        {pending ? "Lager bruker …" : "Lag bruker"}
      </button>
    </form>
  );
}
