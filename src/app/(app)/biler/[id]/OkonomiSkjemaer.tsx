"use client";
import { useState } from "react";
import { Skjema, Send } from "@/components/Skjema";
import { KATEGORI_NAVN, kr, parseKr } from "@/lib/format";
import { KATEGORIER, KATEGORI_GRUPPE, LADESTEDER, LADESTED_NAVN, type Ladested } from "@/lib/kategorier";
import { lagreLading, lagrePost } from "./okonomi-actions";

function Felt(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string }) {
  const { label, ...rest } = props;
  const id = `ok-${rest.name}`;
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" autoComplete="off" {...rest} />
    </div>
  );
}

const desimal = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").trim().replace(",", "."));
  return n > 0 ? n : null;
};

/** Beløpet ladingen blir på, i øre. Totalbeløpet går foran kr/kWh, som i ladingBelop på tjeneren. */
function ladingBlir(f: FormData): number | null {
  const belop = parseKr(String(f.get("belop") ?? ""));
  if (belop != null) return belop;
  const kwh = desimal(f.get("kwh")), pris = desimal(f.get("kr_per_kwh"));
  return kwh != null && pris != null ? Math.round(kwh * pris * 100) : null;
}

/** Ny lading. `sist` er pris og sted fra forrige lading, så det vanligvis holder å fylle inn kWh. */
export function LadingSkjema({ vehicleId, idag, sist }: { vehicleId: number; idag: string; sist: { orePerKwh: number | null; sted: Ladested | null } | null }) {
  const [blir, settBlir] = useState<number | null>(null);
  const sted = sist?.sted ?? "hjemme";
  const pris = sist?.orePerKwh != null ? (sist.orePerKwh / 100).toFixed(2).replace(".", ",") : undefined;
  return (
    <Skjema action={lagreLading} onSuksess={() => settBlir(null)}>
      <div className="grid grid-cols-2 gap-3" onInput={(e) => settBlir(ladingBlir(new FormData(e.currentTarget.closest("form")!)))}>
        <input type="hidden" name="vehicle_id" value={vehicleId} />
        <div className="col-span-2">
          <Felt label="kWh" name="kwh" inputMode="decimal" required />
        </div>
        <div>
          <Felt label="kr per kWh" name="kr_per_kwh" inputMode="decimal" placeholder="1,25" defaultValue={pris} />
          {pris && <span className="hint">Som sist</span>}
        </div>
        <div>
          <label className="label" htmlFor="l-sted">Sted</label>
          {/* key: select tar ellers ikke imot ny standardverdi etter lagring */}
          <select key={sted} id="l-sted" name="sted" className="input" defaultValue={sted}>
            {LADESTEDER.map((s) => (
              <option key={s} value={s}>{LADESTED_NAVN[s]}</option>
            ))}
          </select>
          {sist?.sted && <span className="hint">Som sist</span>}
        </div>
        <div className="col-span-2">
          <Felt label="Dato" name="dato" type="date" defaultValue={idag} required />
        </div>
        <details className="col-span-2">
          <summary className="lenke flex min-h-11 w-fit cursor-pointer items-center text-sm">Totalbeløp, km-stand og notat</summary>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <Felt label="Totalbeløp (kr)" name="belop" inputMode="decimal" />
              <span className="hint">Brukes i stedet for kr per kWh.</span>
            </div>
            <Felt label="Km-stand" name="km" inputMode="numeric" />
            <div className="col-span-2">
              <Felt label="Notat" name="notat" placeholder="f.eks. navn på ladestasjonen" />
            </div>
          </div>
        </details>
        <div className="col-span-2 flex items-center justify-between gap-3">
          <span className="text-sm text-dempet" aria-live="polite">{blir != null && <>Blir <strong className="text-lg text-tekst tabular-nums">{kr(blir)}</strong></>}</span>
          <Send>Lagre lading</Send>
        </div>
      </div>
    </Skjema>
  );
}

export interface PostStart {
  id?: number;
  kategori?: string;
  beskrivelse?: string;
  belop?: string;
  frekvens?: string;
  start_dato?: string;
  slutt_dato?: string;
}

export function PostSkjema({ vehicleId, start, idag }: { vehicleId: number; start?: PostStart; idag: string }) {
  const lopende = KATEGORIER.filter((k) => KATEGORI_GRUPPE[k] === "lopende");
  return (
    <Skjema action={lagrePost} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      {start?.id && <input type="hidden" name="post_id" value={start.id} />}
      <div>
        <label className="label" htmlFor="p-kat">Kategori</label>
        <select id="p-kat" name="kategori" className="input" defaultValue={start?.kategori ?? "forsikring"}>
          {lopende.map((k) => (
            <option key={k} value={k}>{KATEGORI_NAVN[k]}</option>
          ))}
        </select>
      </div>
      <Felt label="Beskrivelse" name="beskrivelse" defaultValue={start?.beskrivelse} placeholder="f.eks. Garasjeleie" />
      <Felt label="Beløp per periode (kr)" name="belop" inputMode="decimal" required defaultValue={start?.belop} />
      <div>
        <label className="label" htmlFor="p-frekvens">Frekvens</label>
        <select id="p-frekvens" name="frekvens" className="input" defaultValue={start?.frekvens ?? "maanedlig"}>
          <option value="maanedlig">Månedlig</option>
          <option value="kvartalsvis">Kvartalsvis</option>
          <option value="aarlig">Årlig</option>
        </select>
      </div>
      <Felt label="Startdato" name="start_dato" type="date" required defaultValue={start?.start_dato ?? idag} />
      <Felt label="Sluttdato (valgfri)" name="slutt_dato" type="date" defaultValue={start?.slutt_dato} />
      <div className="col-span-2 sm:col-span-3">
        <Send className="btn-primary">{start?.id ? "Lagre endringer" : "Opprett fast kostnad"}</Send>
      </div>
    </Skjema>
  );
}
