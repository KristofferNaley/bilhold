"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Ikon } from "@/components/Ikon";
import type { SkjemaState } from "@/components/Skjema";
import { MAKS_FILSTORRELSE } from "@/lib/filtype";
import { lastOpp } from "@/lib/opplasting-klient";
import { slettVedlegg } from "./actions";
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

export interface AvtaleVedlegg {
  id: number;
  navn: string;
  storrelse: number;
}

const stoerrelse = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} kB`);

/** Felt som hører sammen, med overskrift. */
function Gruppe({ tittel, children }: { tittel: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0 border-t border-kant pt-4">
      <legend className="float-left mb-3 w-full text-base font-semibold">{tittel}</legend>
      <div className="clear-both grid grid-cols-2 gap-x-4 gap-y-3">{children}</div>
    </fieldset>
  );
}

/** Ny eller eksisterende forsikringsavtale. Uten `avtale` er skjemaet tomt og lager en ny. */
export function AvtaleModal({ vehicleId, avtale, vedlegg, lopende }: { vehicleId: number; avtale: AvtaleSkjemaData | null; vedlegg: AvtaleVedlegg[]; lopende: string | null }) {
  const router = useRouter();
  const sti = usePathname();
  const params = useSearchParams();
  const ref = useRef<HTMLDialogElement>(null);
  const tittel = useRef<HTMLHeadingElement>(null);
  const [grenseValg, setGrenseValg] = useState(avtale?.kmGrense == null ? "" : KM_GRENSER.includes(avtale.kmGrense) ? String(avtale.kmGrense) : "egen");
  // Settes når avtalen er lagret, så et nytt forsøk etter en mislykket opplasting endrer den i stedet for å lage en til
  const [avtaleId, setAvtaleId] = useState(avtale?.id ?? null);
  const [filer, setFiler] = useState<File[]>([]);
  const [sletter, setSletter] = useState<number | null>(null);
  const forStor = filer.some((f) => f.size > MAKS_FILSTORRELSE);
  const lukk = () => {
    const p = new URLSearchParams(params.toString());
    p.delete("avtale");
    if (p.get("rediger") === "forsikring") p.delete("rediger");
    router.replace(p.size ? `${sti}?${p}` : sti, { scroll: false });
  };
  useEffect(() => {
    ref.current?.showModal();
    // Ellers havner fokus på lukkeknappen
    tittel.current?.focus();
  }, []);
  const [state, kjor, venter] = useActionState(async (_p: SkjemaState, { slett, fd }: { slett: boolean; fd: FormData }) => {
    const r = slett ? await slettAvtaleAction(null, fd) : await lagreAvtale(null, fd);
    if (!r?.ok) return r;
    if (!slett && filer.length > 0) {
      const id = r.data!.avtaleId!;
      setAvtaleId(id);
      const o = await lastOpp(filer, { vehicleId, avtaleId: id, dokumenttype: "forsikring" });
      if (!o.ok) return { feil: `Avtalen er lagret, men vedleggene ble ikke lastet opp: ${o.feil ?? "ukjent feil."}` };
    }
    lukk();
    router.refresh();
    return r;
  }, null);
  const fjernVedlegg = async (v: AvtaleVedlegg) => {
    if (!window.confirm(`Slette «${v.navn}»? Filen slettes også fra bilens dokumenter, og det kan ikke angres.`)) return;
    setSletter(v.id);
    const fd = new FormData();
    fd.set("vehicle_id", String(vehicleId));
    fd.set("attachment_id", String(v.id));
    await slettVedlegg(fd);
    router.refresh();
    setSletter(null);
  };
  const ca = (v: number | null | undefined) => (v == null ? undefined : `ca. ${v.toLocaleString("nb-NO")}`);
  return (
    <dialog
      ref={ref}
      onClose={lukk}
      aria-labelledby="avtale-tittel"
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(64rem,calc(100vw-1.5rem))] max-w-none overflow-hidden rounded-2xl border border-kant bg-flate p-0 text-tekst backdrop:bg-black/60"
    >
      <form
        className="flex max-h-[calc(100dvh-1.625rem)] flex-col"
        onSubmit={(e) => {
          // Ikke form action: den ville tømt feltene når lagringen gir en feilmelding
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => kjor({ slett: false, fd }));
        }}
      >
        <input type="hidden" name="vehicle_id" value={vehicleId} />
        {avtaleId != null && <input type="hidden" name="avtale_id" value={avtaleId} />}
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5 pb-4">
          <div>
            <h2 id="avtale-tittel" ref={tittel} tabIndex={-1} style={{ outline: "none" }} className="text-lg font-semibold">{avtale ? "Rediger forsikringsavtale" : "Ny forsikringsavtale"}</h2>
            {!avtale && lopende && <p className="text-sm text-dempet">{lopende} avsluttes dagen før den nye starter, og blir liggende i historikken.</p>}
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Lukk" className="-m-1 flex h-9 w-9 shrink-0 items-center justify-center rounded text-dempet hover:text-tekst">×</button>
        </div>
        <div className="grid min-h-0 content-start gap-x-8 gap-y-5 overflow-y-auto px-5 pb-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-5">
            <Gruppe tittel="Avtalen">
              <div className="col-span-2">
                <label className="label" htmlFor="a-selskap">Selskap</label>
                <input id="a-selskap" name="selskap" defaultValue={avtale?.selskap} required className="input" />
              </div>
              <div>
                <label className="label" htmlFor="a-fra">Gjelder fra</label>
                <input id="a-fra" name="fra" type="date" defaultValue={avtale?.fra} required={!avtale || avtale.fra !== ""} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="a-til">Til og med</label>
                <input id="a-til" name="til" type="date" defaultValue={avtale?.til} className="input" />
                <span className="hint">Tomt mens avtalen løper.</span>
              </div>
              <div>
                <label className="label" htmlFor="a-fornyelse">Fornyelsesdato</label>
                <input id="a-fornyelse" name="fornyelse" type="date" defaultValue={avtale?.fornyelse} className="input" />
                <span className="hint">Tomt regnes som ett år etter start.</span>
              </div>
              <div>
                <label className="label" htmlFor="a-egenandel">Egenandel (kr)</label>
                <input id="a-egenandel" name="egenandel" inputMode="decimal" defaultValue={avtale?.egenandel} className="input" />
              </div>
            </Gruppe>
            <Gruppe tittel="Kjørelengde">
              <div className="col-span-2">
                <label className="label" htmlFor="a-grense">Km-grense per år</label>
                <div className="flex gap-4">
                  <select id="a-grense" name="km_grense_valg" value={grenseValg} onChange={(e) => setGrenseValg(e.target.value)} className="input">
                    <option value="">Ikke oppgitt</option>
                    {KM_GRENSER.map((g) => (
                      <option key={g} value={g}>{g.toLocaleString("nb-NO")} km</option>
                    ))}
                    <option value="egen">Egendefinert …</option>
                  </select>
                  {grenseValg === "egen" && (
                    <input name="km_grense_egen" inputMode="numeric" aria-label="Egendefinert km-grense" placeholder="f.eks. 35000" defaultValue={avtale?.kmGrense ?? ""} className="input" required />
                  )}
                </div>
              </div>
              <div>
                <label className="label" htmlFor="a-start-km">Km ved start</label>
                <input id="a-start-km" name="start_km" inputMode="numeric" defaultValue={avtale?.startKm} placeholder={ca(avtale?.utledetStartKm)} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="a-slutt-km">Km ved slutt</label>
                <input id="a-slutt-km" name="slutt_km" inputMode="numeric" defaultValue={avtale?.sluttKm} placeholder={ca(avtale?.utledetSluttKm)} className="input" />
              </div>
              <p className="col-span-2 -mt-2 text-xs text-dempet">Tomme km-felt regnes ut av avlesningene rundt datoen.</p>
            </Gruppe>
          </div>
          <div className="min-w-0 space-y-5">
            <Gruppe tittel="Pris">
              <div>
                <label className="label" htmlFor="a-premie">Premie per år (kr)</label>
                <input id="a-premie" name="premie" inputMode="decimal" defaultValue={avtale?.premie} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="a-betaling">Betales</label>
                <select id="a-betaling" name="betaling" defaultValue={avtale?.betaling} className="input">
                  <option value="">Ikke oppgitt</option>
                  <option value="maanedlig">Månedlig</option>
                  <option value="kvartalsvis">Kvartalsvis</option>
                  <option value="aarlig">Årlig</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="a-tfa">Trafikkforsikringsavgift (kr)</label>
                <input id="a-tfa" name="tfa_belop" inputMode="decimal" defaultValue={avtale?.tfaBelop} className="input" />
              </div>
              <div className="self-end">
                <label className="label" htmlFor="a-tfa-frekvens">Avgift oppgitt per</label>
                <select id="a-tfa-frekvens" name="tfa_frekvens" defaultValue={avtale?.tfaFrekvens || "maanedlig"} className="input">
                  <option value="maanedlig">Måned</option>
                  <option value="kvartalsvis">Kvartal</option>
                  <option value="aarlig">År</option>
                </select>
              </div>
              <label className="col-span-2 flex items-start gap-2.5 text-sm">
                <input type="checkbox" name="tfa_i_premien" value="1" defaultChecked={avtale?.tfaIPremien ?? true} className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="font-medium">Avgiften er med i premien</span>
                  <span className="block text-xs text-dempet">Fjern haken hvis den kommer i tillegg, så legges den til hvert trekk.</span>
                </span>
              </label>
              <label className="col-span-2 flex items-start gap-2.5 text-sm">
                <input type="checkbox" name="fast_kostnad" value="1" defaultChecked={avtale ? avtale.fastKostnad : true} className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="font-medium">Før avtalen som fast kostnad</span>
                  <span className="block text-xs text-dempet">Løper fra avtalens start til den slutter. Trekk du alt har ført selv, hoppes over. Endrer du premien, gjelder det bare nye trekk.</span>
                </span>
              </label>
            </Gruppe>
            <Gruppe tittel="Vedlegg">
              <div className="col-span-2 min-w-0 space-y-3">
                {vedlegg.length + filer.length > 0 && (
                  <ul className="divide-y divide-kant rounded-lg border border-kant text-sm">
                    {vedlegg.map((v) => (
                      <li key={v.id} className="flex items-center gap-3 px-3 py-2">
                        <a href={`/api/filer/${v.id}`} target="_blank" rel="noopener" className="lenke min-w-0 flex-1 truncate">{v.navn}</a>
                        <span className="shrink-0 text-xs text-dempet tabular-nums">{stoerrelse(v.storrelse)}</span>
                        <button type="button" disabled={venter || sletter != null} onClick={() => fjernVedlegg(v)} aria-label={`Slett ${v.navn}`} className="shrink-0 rounded px-1.5 py-1 text-feil hover:bg-feil-flate disabled:opacity-60">
                          {sletter === v.id ? "Sletter …" : "Slett"}
                        </button>
                      </li>
                    ))}
                    {filer.map((f, i) => (
                      <li key={`ny-${i}`} className="flex items-center gap-3 px-3 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{f.name}</span>
                          {f.size > MAKS_FILSTORRELSE ? <span className="block text-xs text-feil">For stor, maks 15 MB per fil.</span> : <span className="block text-xs text-dempet">Lastes opp når du lagrer</span>}
                        </span>
                        <span className="shrink-0 text-xs text-dempet tabular-nums">{stoerrelse(f.size)}</span>
                        <button type="button" disabled={venter} onClick={() => setFiler((x) => x.filter((_, n) => n !== i))} aria-label={`Fjern ${f.name}`} className="shrink-0 rounded px-1.5 py-1 text-dempet hover:text-tekst">Fjern</button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <label className="btn cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
                    <Ikon navn="vedlegg" storrelse={16} /> Legg til filer
                    <input
                      type="file"
                      multiple
                      disabled={venter}
                      accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
                      className="sr-only"
                      onChange={(e) => {
                        const nye = [...(e.target.files ?? [])];
                        setFiler((x) => [...x, ...nye]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <span className="text-xs text-dempet">Polise eller vilkår. PDF eller bilde, maks 15 MB.</span>
                </div>
              </div>
            </Gruppe>
          </div>
        </div>
        <div className="shrink-0 space-y-3 border-t border-kant px-5 py-4">
          {state?.feil && <p role="alert" className="rounded-lg border border-feil/40 bg-feil-flate px-3 py-2 text-sm text-feil">{state.feil}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {avtale && (
              <button
                type="button"
                disabled={venter}
                className="mr-auto text-sm text-feil hover:underline"
                onClick={(e) => {
                  if (!window.confirm(`Slette avtalen fra historikken? Kostnader som allerede er registrert beholdes.${vedlegg.length ? " Vedleggene blir liggende i bilens dokumenter." : ""}`)) return;
                  const fd = new FormData(e.currentTarget.form!);
                  startTransition(() => kjor({ slett: true, fd }));
                }}
              >
                Slett avtalen
              </button>
            )}
            <button type="button" className="btn" onClick={() => ref.current?.close()}>Avbryt</button>
            <button className="btn-primary" disabled={venter || forStor}>{venter ? "Lagrer …" : "Lagre"}</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
