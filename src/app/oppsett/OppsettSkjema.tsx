"use client";
import { useActionState } from "react";
import { opprettAdmin, type OppsettState } from "./actions";

export function OppsettSkjema() {
  const [state, action, pending] = useActionState(opprettAdmin, null as OppsettState);
  const felt = (navn: string, tekst: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block">
      <span className="label">{tekst}</span>
      <input name={navn} required defaultValue={state?.verdier?.[navn]} className="input" {...props} />
    </label>
  );
  return (
    <form action={action} className="space-y-3">
      {felt("kode", "Engangskode fra serverloggen", { autoFocus: true, autoComplete: "off", autoCapitalize: "characters", spellCheck: false })}
      {felt("navn", "Navn", { autoComplete: "name" })}
      {felt("epost", "E-post", { type: "email", autoComplete: "email", autoCapitalize: "none" })}
      {felt("passord", "Passord (minst 10 tegn)", { type: "password", minLength: 10, autoComplete: "new-password" })}
      {felt("gjenta", "Gjenta passord", { type: "password", minLength: 10, autoComplete: "new-password" })}
      {state?.feil && <p className="text-sm text-feil">{state.feil}</p>}
      <button className="btn-primary w-full py-3" disabled={pending}>
        {pending ? "Oppretter …" : "Opprett administrator"}
      </button>
    </form>
  );
}
