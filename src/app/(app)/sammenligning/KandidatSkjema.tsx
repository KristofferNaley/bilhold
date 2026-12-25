"use client";
import { Skjema, Send } from "@/components/Skjema";
import { lagreKandidat } from "./actions";

function Felt(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; hint?: string }) {
  const { label, hint, ...rest } = props;
  return (
    <div>
      <label className="label" htmlFor={`k-${rest.name}`}>{label}</label>
      <input id={`k-${rest.name}`} className="input" autoComplete="off" {...rest} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function KandidatSkjema() {
  return (
    <Skjema action={lagreKandidat} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div className="col-span-2 sm:col-span-1"><Felt label="Navn" name="navn" required placeholder="Ioniq 5 2023" /></div>
      <Felt label="Pris (kr)" name="pris" inputMode="decimal" required />
      <Felt label="Forsikring per år (kr)" name="forsikring" inputMode="decimal" />
      <Felt label="Verditap per år (kr)" name="verditap" inputMode="decimal" />
      <Felt label="Forbruk" name="forbruk" inputMode="decimal" placeholder="17,5" />
      <div>
        <label className="label" htmlFor="k-enhet">Enhet</label>
        <select id="k-enhet" name="forbruk_enhet" className="input">
          <option value="kwh_per_100km">kWh/100 km</option>
          <option value="l_per_mil">l/mil</option>
        </select>
      </div>
      <Felt label="Energipris (kr/kWh eller kr/l)" name="energipris" inputMode="decimal" hint="Tomt for elbil = ditt eget snitt fra lading." />
      <div className="col-span-2 sm:col-span-2 sm:self-end"><Send className="btn-primary">Legg til kandidat</Send></div>
    </Skjema>
  );
}
