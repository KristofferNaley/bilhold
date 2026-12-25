"use client";
import { Skjema, Send } from "@/components/Skjema";
import { KATEGORI_NAVN } from "@/lib/format";
import { KATEGORIER, KATEGORI_GRUPPE, LADESTEDER } from "@/lib/kategorier";
import { lagreBudsjett, lagreLading, lagrePost } from "./okonomi-actions";

const STED: Record<(typeof LADESTEDER)[number], string> = { hjemme: "Hjemme", jobb: "Jobb", offentlig: "Offentlig" };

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

export function BudsjettSkjema({ vehicleId, aar }: { vehicleId: number; aar: number }) {
  return (
    <Skjema action={lagreBudsjett} className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:items-end">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      <div>
        <label className="label" htmlFor="b-aar">År</label>
        <select id="b-aar" name="aar" defaultValue={aar} className="input">
          {[aar - 1, aar, aar + 1].map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="b-type">Gjelder</label>
        <select id="b-type" name="type" className="input">
          <option value="samlet">Samlet</option>
          <option value="hendelse">Hendelser</option>
          <option value="lopende">Løpende</option>
        </select>
      </div>
      <Felt label="Budsjett (kr)" name="belop" inputMode="decimal" required />
      <Send className="btn col-span-2 sm:col-span-1">Lagre budsjett</Send>
    </Skjema>
  );
}

export function LadingSkjema({ vehicleId, idag }: { vehicleId: number; idag: string }) {
  return (
    <Skjema action={lagreLading} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      <Felt label="Dato" name="dato" type="date" defaultValue={idag} required />
      <Felt label="kWh" name="kwh" inputMode="decimal" required />
      <div>
        <label className="label" htmlFor="l-sted">Sted</label>
        <select id="l-sted" name="sted" className="input" defaultValue="hjemme">
          {LADESTEDER.map((s) => (
            <option key={s} value={s}>{STED[s]}</option>
          ))}
        </select>
      </div>
      <Felt label="kr per kWh" name="kr_per_kwh" inputMode="decimal" placeholder="1,25" />
      <Felt label="Eller totalbeløp (kr)" name="belop" inputMode="decimal" />
      <Felt label="Km-stand (valgfritt)" name="km" inputMode="numeric" />
      <div className="col-span-2 sm:col-span-3">
        <Send className="btn">Registrer lading</Send>
        <span className="hint">Oppgi enten kr/kWh eller totalbeløp; den andre regnes ut.</span>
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
