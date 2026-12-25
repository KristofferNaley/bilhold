"use client";
import { useActionState, startTransition, useRef } from "react";
import { Feilmelding } from "./ui";

export type SkjemaState = { feil?: string; ok?: string; data?: Record<string, number> } | null;
export type SkjemaAction = (prev: SkjemaState, form: FormData) => Promise<SkjemaState>;

/**
 * Skjema som sender til en server action uten at React nullstiller feltene
 * (standard for <form action> i React 19). Ved feil står det brukeren skrev igjen.
 */
export function Skjema({
  action,
  children,
  className,
  onSuksess,
}: {
  action: SkjemaAction;
  children: React.ReactNode;
  className?: string;
  onSuksess?: (svar: NonNullable<SkjemaState>) => void | Promise<void>;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(async (prev: SkjemaState, fd: FormData) => {
    const res = await action(prev, fd);
    if (res?.ok && !res.feil) {
      ref.current?.reset();
      await onSuksess?.(res);
    }
    return res;
  }, null);
  return (
    <form
      ref={ref}
      className={className}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      <div className="mt-3 space-y-2 empty:hidden">
        {state?.feil && <Feilmelding>{state.feil}</Feilmelding>}
        {state?.ok && <p className="text-sm text-ok">{state.ok}</p>}
      </div>
    </form>
  );
}

/** Innsendingsknapp som viser "Lagrer …" mens skjemaet sendes (via fieldset disabled). */
export function Send({ children = "Lagre", className = "btn-primary" }: { children?: React.ReactNode; className?: string }) {
  return (
    <button type="submit" className={className}>
      {children}
    </button>
  );
}
