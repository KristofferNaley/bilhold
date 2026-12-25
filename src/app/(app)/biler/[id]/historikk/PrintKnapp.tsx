"use client";
export function PrintKnapp() {
  return (
    <button type="button" className="btn-primary" onClick={() => window.print()}>
      Skriv ut / lagre som PDF
    </button>
  );
}
