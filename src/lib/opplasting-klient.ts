/** Klientside: laster opp filer til /api/opplasting (ikke server action, se ruten for hvorfor). */
export interface OpplastingSvar {
  ok: boolean;
  feil?: string;
  melding?: string;
  antall?: number;
}

export async function lastOpp(
  filer: File[],
  mal: { vehicleId: number; entryId?: number | null; avtaleId?: number | null; formaal?: "vedlegg" | "hovedbilde"; dokumenttype?: string | null; token?: string; meta?: Record<string, string> },
): Promise<OpplastingSvar> {
  const fd = new FormData();
  fd.set("vehicle_id", String(mal.vehicleId));
  if (mal.entryId) fd.set("entry_id", String(mal.entryId));
  if (mal.avtaleId) fd.set("avtale_id", String(mal.avtaleId));
  if (mal.formaal) fd.set("formaal", mal.formaal);
  if (mal.dokumenttype) fd.set("dokumenttype", mal.dokumenttype);
  if (mal.token) fd.set("token", mal.token);
  for (const [k, v] of Object.entries(mal.meta ?? {})) if (v) fd.set(k, v);
  for (const f of filer) fd.append("fil", f);
  try {
    const res = await fetch("/api/opplasting", { method: "POST", body: fd });
    const data = (await res.json().catch(() => null)) as OpplastingSvar | null;
    if (data) return data;
    return {
      ok: false,
      feil:
        res.status === 403
          ? "Opplastingen ble stoppet av nettverket (Cloudflare). Prøv igjen, eller si fra."
          : `Opplastingen feilet (HTTP ${res.status}).`,
    };
  } catch {
    return { ok: false, feil: "Fikk ikke kontakt med serveren." };
  }
}
