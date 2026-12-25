"use client";
import { useActionState } from "react";
import { avvis, godkjenn } from "./actions";

export function GodkjennSkjema({ params, innlogget }: { params: Record<string, string | undefined>; innlogget: string | null }) {
  const [state, action, pending] = useActionState(godkjenn, null);
  const skjulte = Object.entries(params).map(([k, v]) => (v != null ? <input key={k} type="hidden" name={k} value={v} /> : null));
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        {skjulte}
        {innlogget ? (
          <p className="text-sm muted">
            Du er logget inn som <strong className="text-tekst">{innlogget}</strong>.
          </p>
        ) : (
          <>
            <label className="block">
              <span className="label">E-post</span>
              <input type="text" name="epost" required autoFocus autoComplete="username" autoCapitalize="none" inputMode="email" className="input" />
            </label>
            <label className="block">
              <span className="label">Passord</span>
              <input type="password" name="passord" required autoComplete="current-password" className="input" />
            </label>
          </>
        )}
        {state?.feil && <p className="text-sm text-feil">{state.feil}</p>}
        <button type="submit" disabled={pending} className="btn-primary w-full py-3">
          {pending ? "Godkjenner …" : "Godkjenn tilgang"}
        </button>
      </form>
      <form action={avvis}>
        {skjulte}
        <button type="submit" className="btn w-full">
          Avvis
        </button>
      </form>
    </div>
  );
}
