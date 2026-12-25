"use client";
import { useFormStatus } from "react-dom";

export function LagreKnapp({ children = "Lagre", className = "btn-primary" }: { children?: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? "Lagrer …" : children}
    </button>
  );
}

/** Innsendingsknapp som ber om bekreftelse først. */
export function BekreftKnapp({
  children,
  sporsmal,
  className = "btn-danger",
}: {
  children: React.ReactNode;
  sporsmal: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      onClick={(e) => {
        if (!confirm(sporsmal)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
