"use client";
import { Ikon } from "@/components/Ikon";
import { useState } from "react";
import { lastOpp } from "@/lib/opplasting-klient";
import { DOKUMENTTYPER, type Dokumenttype } from "@/lib/kategorier";
import { DOKUMENTTYPE_NAVN } from "@/lib/format";

export function LastOppSkjema({ token, dokumenttype }: { token: string; dokumenttype: Dokumenttype | null }) {
  const [type, setType] = useState<string>(dokumenttype ?? "");
  const [status, setStatus] = useState<{ ok: boolean; tekst: string }[]>([]);
  const [laster, setLaster] = useState(false);

  async function send(filer: File[]) {
    if (!filer.length) return;
    setLaster(true);
    const r = await lastOpp(filer, { vehicleId: 0, token, dokumenttype: type || null });
    setLaster(false);
    setStatus((s) => [...s, { ok: r.ok, tekst: r.ok ? `${filer.map((f) => f.name).join(", ")}: ${r.melding}` : (r.feil ?? "Feilet.") }]);
  }

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="label">Type dokument</span>
        <select value={type} onChange={(e) => setType(e.target.value)} className="input">
          <option value="">Vedlegg / bilde</option>
          {DOKUMENTTYPER.map((t) => (
            <option key={t} value={t}>
              {DOKUMENTTYPE_NAVN[t]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="btn-primary cursor-pointer py-4">
          <Ikon navn="kamera" storrelse={18} /> Ta bilde
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={laster}
            onChange={(e) => {
              void send([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <label className="btn cursor-pointer py-4">
          <Ikon navn="vedlegg" storrelse={16} /> Velg filer
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
            className="sr-only"
            disabled={laster}
            onChange={(e) => {
              void send([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {laster && <p className="text-sm muted">Laster opp …</p>}
      <ul className="space-y-1 text-sm">
        {status.map((s, i) => (
          <li key={i} className={s.ok ? "text-ok" : "text-feil"}>
            {s.ok ? "✓ " : "✗ "}
            {s.tekst}
          </li>
        ))}
      </ul>
    </div>
  );
}
