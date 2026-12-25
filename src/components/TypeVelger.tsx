"use client";
import { DOKUMENTTYPER } from "@/lib/kategorier";
import { DOKUMENTTYPE_NAVN } from "@/lib/format";

/** Nedtrekk som lagrer dokumenttypen med en gang den endres. */
export function TypeVelger({ action, attachmentId, verdi }: { action: (f: FormData) => Promise<void>; attachmentId: number; verdi: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="attachment_id" value={attachmentId} />
      <select
        name="dokumenttype"
        defaultValue={verdi}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded border border-kant-sterk bg-transparent px-1 py-0.5 text-xs"
        aria-label="Dokumenttype"
      >
        <option value="">Uten type</option>
        {DOKUMENTTYPER.map((t) => (
          <option key={t} value={t}>
            {DOKUMENTTYPE_NAVN[t]}
          </option>
        ))}
      </select>
    </form>
  );
}
