"use client";

export const AAPNE_KONTO = "bilhold:konto";

/** Åpner «Min konto» fra hvor som helst i appen. */
export function KontoKnapp({ children, className, label }: { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <button type="button" aria-haspopup="dialog" aria-label={label} className={className} onClick={() => window.dispatchEvent(new Event(AAPNE_KONTO))}>
      {children}
    </button>
  );
}
