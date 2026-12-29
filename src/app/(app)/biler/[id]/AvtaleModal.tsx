"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { SkjemaState } from "@/components/Skjema";
import { lagreAvtale, slettAvtaleAction } from "./forsikring-actions";

const KM_GRENSER = [8000, 12000, 16000, 20000, 25000, 30000, 40000];

export interface AvtaleSkjemaData {
  id: number;
  selskap: string;
  fra: string;
  til: string;
  startKm: string;
  sluttKm: string;
  /** Km regnet ut av avlesningene når den ikke er oppgitt; vises som forslag i feltet */
  utledetStartKm: number | null;
  utledetSluttKm: number | null;
  premie: string;
  kmGrense: number | null;
  egenandel: string;
  fornyelse: string;
  betaling: string;
  tfaBelop: string;
  tfaFrekvens: string;
  tfaIPremien: boolean;
  fastKostnad: boolean;
}

/** Ny eller eksisterende forsikringsavtale. Uten `avtale` er skjemaet tomt og lager en ny. */
export function AvtaleModal({ vehicleId, avtale, lopende }: { vehicleId: number; avtale: AvtaleSkjemaData | null; lopende: string | null }) {
  const router = useRouter();
  const sti = usePathname();
  const params = useSearchParams();
  const ref = useRef<HTMLDialogElement>(null);
  const [grenseValg, setGrenseValg] = useState(avtale?.kmGrense == null ? "" : KM_GRENSER.includes(avtale.kmGrense) ? String(avtale.kmGrense) : "egen");
  const lukk = () => {
    const p = new URLSearchParams(params.toString());
    p.delete("avtale");
    if (p.get("rediger") === "forsikring") p.delete("rediger");
    router.replace(p.size ? `${sti}?${p}` : sti, { scroll: false });
  };
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [state, kjor, venter] = useActionState(async (_p: SkjemaState, { slett, fd }: { slett: boolean; fd: FormData }) => {
    const r = slett ? await slettAvtaleAction(null, fd) : await lagreAvtale(null, fd);
    if (r?.ok) {
      lukk();
      router.refresh();
    }
    return r;
  }, null);
  const ca = (v: number | null | undefined) => (v == null ? undefined : `ca. ${v.toLocaleString("nb-NO")}`);
  const valgfritt = <span className="font-normal text-dempet">(valgfritt)</span>;
  return (
    <dialog
      ref={ref}
      onClose={lukk}
      aria-labelledby="avtale-tittel"
      className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-2xl border border-kant bg-flate p-0 text-tekst backdrop:bg-black/60"
    >
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          // Ikke form action: den ville tømt feltene når lagringen gir en feilmelding
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => kjor({ slett: false, fd }));
        }}
      >
        <input type="hidden" name="vehicle_id" value={vehicleId} />
        {avtale && <input type="hidden" name="avtale_id" value={avtale.id} />}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="avtale-tittel" className="text-lg font-semibold">{avtale ? "Rediger forsikringsavtale" : "Ny forsikringsavtale"}</h2>
            {!avtale && lopende && <p className="text-sm text-dempet">{lopende} avsluttes dagen før den nye starter, og blir liggende i historikken.</p>}
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Lukk" className="-m-1 rounded p-2 text-dempet hover:text-tekst">×</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="a-selskap">Selskap</label>
            <input id="a-selskap" name="selskap" defaultValue={avtale?.selskap} required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="a-fra">Gjelder fra</label>
            <input id="a-fra" name="fra" type="date" defaultValue={avtale?.fra} required={!avtale || avtale.fra !== ""} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="a-til">Til og med {valgfritt}</label>
            <input id="a-til" name="til" type="date" defaultValue={avtale?.til} className="input" />
            <span className="hint">La stå tomt så lenge avtalen løper.</span>
          </div>
          <div>
            <label className="label" htmlFor="a-start-km">Km ved start {valgfritt}</label>
            <input id="a-start-km" name="start_km" inputMode="numeric" defaultValue={avtale?.startKm} placeholder={ca(avtale?.utledetStartKm)} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="a-slutt-km">Km ved slutt {valgfritt}</label>
            <input id="a-slutt-km" name="slutt_km" inputMode="numeric" defaultValue={avtale?.sluttKm} placeholder={ca(avtale?.utledetSluttKm)} className="input" />
          </div>
          <p className="text-xs text-dempet sm:col-span-2">Tomme km-felt regnes ut av avlesningene rundt datoen.</p>
          <div>
            <label className="label" htmlFor="a-premie">Premie per år (kr)</label>
            <input id="a-premie" name="premie" inputMode="decimal" defaultValue={avtale?.premie} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="a-betaling">Betalingsfrekvens</label>
            <select id="a-betaling" name="betaling" defaultValue={avtale?.betaling} className="input">
              <option value="">Ikke oppgitt</option>
              <option value="maanedlig">Månedlig</option>
              <option value="kvartalsvis">Kvartalsvis</option>
              <option value="aarlig">Årlig</option>
            </select>
          </div>
          <fieldset className="grid gap-x-4 gap-y-2 rounded-xl border border-kant p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Trafikkforsikringsavgift {valgfritt}</legend>
            <div>
              <label className="label" htmlFor="a-tfa">Beløp (kr)</label>
              <input id="a-tfa" name="tfa_belop" inputMode="decimal" defaultValue={avtale?.tfaBelop} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="a-tfa-frekvens">Oppgitt per</label>
              <select id="a-tfa-frekvens" name="tfa_frekvens" defaultValue={avtale?.tfaFrekvens || "maanedlig"} className="input">
                <option value="maanedlig">Måned</option>
                <option value="kvartalsvis">Kvartal</option>
                <option value="aarlig">År</option>
              </select>
            </div>
            <label className="flex items-start gap-2.5 text-sm sm:col-span-2">
              <input type="checkbox" name="tfa_i_premien" value="1" defaultChecked={avtale?.tfaIPremien ?? true} className="mt-0.5 h-4 w-4" />
              <span>
                <span className="font-medium">Avgiften er med i premien</span>
                <span className="block text-dempet">Da vises den som egen post uten at totalen øker. Fjern haken hvis den kommer i tillegg.</span>
              </span>
            </label>
          </fieldset>
          <div>
            <label className="label" htmlFor="a-grense">Km-grense per år</label>
            <select id="a-grense" name="km_grense_valg" value={grenseValg} onChange={(e) => setGrenseValg(e.target.value)} className="input">
              <option value="">Ikke oppgitt</option>
              {KM_GRENSER.map((g) => (
                <option key={g} value={g}>{g.toLocaleString("nb-NO")} km</option>
              ))}
              <option value="egen">Egendefinert …</option>
            </select>
            {grenseValg === "egen" && (
              <input name="km_grense_egen" inputMode="numeric" aria-label="Egendefinert km-grense" placeholder="f.eks. 35000" defaultValue={avtale?.kmGrense ?? ""} className="input mt-2" required />
            )}
          </div>
          <div>
            <label className="label" htmlFor="a-egenandel">Egenandel (kr)</label>
            <input id="a-egenandel" name="egenandel" inputMode="decimal" defaultValue={avtale?.egenandel} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="a-fornyelse">Fornyelsesdato</label>
            <input id="a-fornyelse" name="fornyelse" type="date" defaultValue={avtale?.fornyelse} className="input" />
            <span className="hint">Tomt felt regnes som ett år etter start.</span>
          </div>
        </div>
        <label className="flex items-start gap-2.5 rounded-xl border border-kant p-3 text-sm">
          <input type="checkbox" name="fast_kostnad" value="1" defaultChecked={avtale ? avtale.fastKostnad : true} className="mt-0.5 h-4 w-4" />
          <span>
            <span className="font-medium">Før avtalen som fast kostnad</span>
            <span className="block text-dempet">Løper fra avtalens start til den slutter. Trekk du alt har ført selv, hoppes over. Endrer du premien, gjelder det bare nye trekk.</span>
          </span>
        </label>
        {state?.feil && <p role="alert" className="rounded-lg border border-feil/40 bg-feil-flate px-3 py-2 text-sm text-feil">{state.feil}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {avtale && (
            <button
              type="button"
              disabled={venter}
              className="mr-auto text-sm text-feil hover:underline"
              onClick={(e) => {
                if (!window.confirm("Slette avtalen fra historikken? Kostnader som allerede er registrert beholdes.")) return;
                const fd = new FormData(e.currentTarget.form!);
                startTransition(() => kjor({ slett: true, fd }));
              }}
            >
              Slett avtalen
            </button>
          )}
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Avbryt</button>
          <button className="btn-primary" disabled={venter}>{venter ? "Lagrer …" : "Lagre"}</button>
        </div>
      </form>
    </dialog>
  );
}
