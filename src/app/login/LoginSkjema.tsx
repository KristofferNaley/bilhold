"use client";
import { useActionState } from "react";
import { loggInn } from "./actions";

export function LoginSkjema({ neste }: { neste: string }) {
  const [state, action, pending] = useActionState(loggInn, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="neste" value={neste} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">E-post</span>
        <input
          type="text"
          name="epost"
          autoComplete="username"
          autoCapitalize="none"
          inputMode="email"
          required
          autoFocus
          defaultValue={state?.epost}
          className="input"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Passord</span>
        <input type="password" name="passord" autoComplete="current-password" required className="input" />
      </label>
      {state?.feil && <p className="text-sm text-feil">{state.feil}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Logger inn …" : "Logg inn"}
      </button>
    </form>
  );
}
