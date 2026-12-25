"use client";
import { Ikon } from "@/components/Ikon";
import { useState } from "react";
import { Skjema, Send } from "@/components/Skjema";
import { useRouter } from "next/navigation";
import { lastOpp } from "@/lib/opplasting-klient";
import { DOKUMENTTYPER } from "@/lib/kategorier";
import { DOKUMENTTYPE_NAVN } from "@/lib/format";
import { lagreKmAvlesning, lagrePaaminnelse, lagreVerdivurdering } from "./actions";

export function VerdivurderingSkjema({ vehicleId, idag }: { vehicleId: number; idag: string }) {
  return (
    <Skjema action={lagreVerdivurdering} className="grid grid-cols-2 gap-3">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      <Felt label="Dato" name="dato" type="date" defaultValue={idag} required />
      <Felt label="Estimert verdi (kr)" name="verdi" inputMode="decimal" required placeholder="250 000" />
      <div className="col-span-2">
        <Felt label="Kilde" name="kilde" placeholder="Finn.no, bilhandler …" />
      </div>
      <Send className="btn col-span-2 sm:col-span-1 sm:justify-self-start">Legg til</Send>
    </Skjema>
  );
}

export function KmSkjema({ vehicleId, idag }: { vehicleId: number; idag: string }) {
  return (
    <Skjema action={lagreKmAvlesning} className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      <Felt label="Dato" name="dato" type="date" defaultValue={idag} required />
      <Felt label="Km-stand" name="km" inputMode="numeric" required />
      <Send className="btn col-span-2 sm:col-span-1">Registrer km</Send>
    </Skjema>
  );
}

export function PaaminnelseSkjema({ vehicleId }: { vehicleId: number }) {
  return (
    <Skjema action={lagrePaaminnelse} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      <div className="col-span-2 sm:col-span-3">
        <label className="label" htmlFor="p-type">
          Type
        </label>
        <input id="p-type" name="type" list="p-typer" required className="input" placeholder="service, dekkskift …" />
        <datalist id="p-typer">
          {["service", "dekkskift", "dekkrotasjon", "eu_kontroll", "registerreim", "bremsevaeske"].map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <span className="hint">«eu_kontroll» bruker fristen fra Statens vegvesen og trenger ikke intervall.</span>
      </div>
      <Felt label="Intervall km" name="intervall_km" inputMode="numeric" placeholder="15 000" />
      <Felt label="Intervall måneder" name="intervall_mnd" inputMode="numeric" placeholder="12" />
      <span className="hidden sm:block" />
      <Felt label="Sist utført" name="sist_utfort_dato" type="date" />
      <Felt label="Km sist utført" name="sist_utfort_km" inputMode="numeric" />
      <div className="col-span-2 sm:col-span-1 sm:self-end">
        <Send className="btn w-full">Legg til påminnelse</Send>
      </div>
    </Skjema>
  );
}

export function GalleriOpplasting({ vehicleId, medType = false, knapp = "Velg bilder eller PDF", leverandorer = [] }: { vehicleId: number; medType?: boolean; knapp?: string; leverandorer?: string[] }) {
  const router = useRouter();
  const [type, setType] = useState("");
  const tomMeta = { dokument_dato: "", km: "", leverandor: "", tittel: "" };
  const [meta, setMeta] = useState(tomMeta);
  const felt = (navn: keyof typeof tomMeta) => ({ value: meta[navn], onChange: (e: { target: { value: string } }) => setMeta((m) => ({ ...m, [navn]: e.target.value })) });
  const [valgt, setValgt] = useState<File[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; tekst: string } | null>(null);
  const [laster, setLaster] = useState(false);
  return (
    <div className="space-y-2">
      {medType && valgt.length > 0 && (
        <fieldset className="grid gap-3 rounded-xl border border-kant p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">{valgt.length === 1 ? valgt[0]!.name : `${valgt.length} filer (samme opplysninger på alle)`}</legend>
          <label className="block"><span className="label">Type</span>
            <select value={type} onChange={(e) => setType(e.target.value)} className="input w-full">
              <option value="">Velg type …</option>
              {DOKUMENTTYPER.map((t) => (
                <option key={t} value={t}>{DOKUMENTTYPE_NAVN[t]}</option>
              ))}
            </select>
          </label>
          <label className="block"><span className="label">Dato</span><input type="date" className="input w-full" {...felt("dokument_dato")} /></label>
          <label className="block"><span className="label">Km-stand</span><input inputMode="numeric" className="input w-full" {...felt("km")} /></label>
          <label className="block"><span className="label">Leverandør</span>
            <input list="last-opp-leverandorer" autoComplete="off" className="input w-full" {...felt("leverandor")} />
            <datalist id="last-opp-leverandorer">{leverandorer.map((l) => <option key={l} value={l} />)}</datalist>
          </label>
          <label className="block sm:col-span-2"><span className="label">Eget navn (valgfritt)</span><input className="input w-full" placeholder="Automatisk: type · regnr · dato" {...felt("tittel")} /></label>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn cursor-pointer">
          <Ikon navn="vedlegg" storrelse={16} /> {knapp}
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
            className="sr-only"
            onChange={(e) => {
              setValgt([...(e.target.files ?? [])]);
              setStatus(null);
              e.target.value = "";
            }}
          />
        </label>
        {valgt.length > 0 && (
          <button
            type="button"
            className="btn-primary"
            disabled={laster}
            onClick={async () => {
              setLaster(true);
              // Et dokument uten type får «Annet», så et bilde av et papir ikke havner blant bilbildene
              const r = await lastOpp(valgt, { vehicleId, dokumenttype: medType ? type || "annet" : null, meta: medType ? meta : undefined });
              setLaster(false);
              setStatus({ ok: r.ok, tekst: r.ok ? (r.melding ?? "Lastet opp.") : (r.feil ?? "Opplastingen feilet.") });
              if (r.ok) {
                setValgt([]);
                setType("");
                setMeta(tomMeta);
                router.refresh();
              }
            }}
          >
            {laster ? "Laster opp …" : `Last opp ${valgt.length === 1 ? "1 fil" : `${valgt.length} filer`}`}
          </button>
        )}
      </div>
      {valgt.length > 0 && <p className="text-sm muted">{valgt.map((f) => f.name).join(", ")}</p>}
      {status && <p className={`text-sm ${status.ok ? "text-ok" : "text-feil"}`}>{status.tekst}</p>}
    </div>
  );
}

function Felt(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string }) {
  const { label, ...rest } = props;
  const id = `f-${rest.name}`;
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" autoComplete="off" {...rest} />
    </div>
  );
}
