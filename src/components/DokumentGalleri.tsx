"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ikon } from "./Ikon";
import { DOKUMENTTYPER } from "@/lib/kategorier";
import { DOKUMENTTYPE_NAVN, dato as datoTekst, km as kmTekst } from "@/lib/format";
import { dokumentNavn } from "@/lib/dokumentnavn";
import { TOMT_FILTER, filtrer, leverandorNokkel, type Dokumentfilter } from "@/lib/dokumentfilter";
import { lagreDokumentAction, slettVedlegg } from "@/app/(app)/biler/[id]/actions";

import type { DokumentRad } from "@/lib/dokumentrad";
export type { DokumentRad };

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} kB`);
const typeNavn = (t: string | null) => (t ? (DOKUMENTTYPE_NAVN as Record<string, string>)[t] ?? t : "Uten type");

/** Dokumenter som kort med forhåndsvisning. Trykk på et kort for å lese det i appen, endre type, laste ned eller slette. */
export function DokumentGalleri({ dokumenter, leverandorer }: { dokumenter: DokumentRad[]; leverandorer: string[] }) {
  const [filter, setFilter] = useState<Dokumentfilter>(TOMT_FILTER);
  const [aapen, setAapen] = useState<number | null>(null);
  const sett = (k: keyof Dokumentfilter, v: string) => setFilter((f) => ({ ...f, [k]: v }));
  const typer = useMemo(() => [...new Set(dokumenter.map((d) => d.dokumenttype ?? ""))], [dokumenter]);
  const biler = useMemo(() => [...new Map(dokumenter.map((d) => [String(d.vehicleId), d.bil ? `${d.bil.navn} (${d.regnr})` : d.regnr]))], [dokumenter]);
  const valgLev = useMemo(() => [...new Map(dokumenter.flatMap((d) => (d.leverandor ? [[leverandorNokkel(d.leverandor), d.leverandor] as const] : [])))].sort((a, b) => a[1].localeCompare(b[1], "nb")), [dokumenter]);
  const aarValg = useMemo(() => [...new Set(dokumenter.map((d) => d.dokumentDato?.slice(0, 4) ?? "uten"))].sort((a, b) => (a === "uten" ? 1 : b === "uten" ? -1 : b.localeCompare(a))), [dokumenter]);
  const synlige = filtrer(dokumenter, filter);
  const utenType = filtrer(dokumenter, filter, "type");
  const filtrert = Object.entries(filter).some(([k, v]) => v !== TOMT_FILTER[k as keyof Dokumentfilter]);
  const idx = synlige.findIndex((d) => d.id === aapen);

  if (dokumenter.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-kant-sterk px-6 py-10 text-center">
        <span className="text-dempet"><Ikon navn="dokumenter" storrelse={32} /></span>
        <p className="font-medium">Ingen dokumenter ennå</p>
        <p className="text-sm text-dempet">Last opp kjøpekontrakt, kontrollseddel, vognkort eller kvitteringer.</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <input type="search" value={filter.sok} onChange={(e) => sett("sok", e.target.value)} placeholder="Søk i navn, leverandør, regnr …" aria-label="Søk i dokumenter" className="input col-span-2 sm:w-64" />
        {biler.length > 1 && (
          <select value={filter.bil} onChange={(e) => sett("bil", e.target.value)} aria-label="Filtrer på bil" className="input sm:w-auto">
            <option value="">Alle biler</option>
            {biler.map(([id, navn]) => <option key={id} value={id}>{navn}</option>)}
          </select>
        )}
        {valgLev.length > 0 && (
          <select value={filter.leverandor} onChange={(e) => sett("leverandor", e.target.value)} aria-label="Filtrer på leverandør" className="input sm:w-auto sm:max-w-72">
            <option value="">Alle leverandører</option>
            {valgLev.map(([nokkel, navn]) => <option key={nokkel} value={nokkel}>{navn}</option>)}
          </select>
        )}
        {aarValg.length > 1 && (
          <select value={filter.aar} onChange={(e) => sett("aar", e.target.value)} aria-label="Filtrer på år" className="input sm:w-auto">
            <option value="">Alle år</option>
            {aarValg.map((a) => <option key={a} value={a}>{a === "uten" ? "Uten dato" : a}</option>)}
          </select>
        )}
        {filtrert && <button type="button" onClick={() => setFilter(TOMT_FILTER)} className="min-h-9 rounded-lg px-3 text-sm text-accent-lenke hover:underline">Nullstill</button>}
      </div>
      {typer.length > 1 && (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Filtrer på dokumenttype">
          {["alle", ...typer].map((t) => (
            <button
              key={t || "uten"}
              type="button"
              aria-pressed={filter.type === t}
              onClick={() => sett("type", t)}
              className={`min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${filter.type === t ? "border-accent bg-accent text-accent-tekst" : "border-kant-sterk hover:bg-kant/50"}`}
            >
              {t === "alle" ? "Alle" : typeNavn(t || null)} ({t === "alle" ? utenType.length : utenType.filter((d) => (d.dokumenttype ?? "") === t).length})
            </button>
          ))}
        </div>
      )}
      {synlige.length === 0 && <p role="status" className="py-6 text-center text-sm text-dempet">Ingen dokumenter passer filtrene.</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {synlige.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => setAapen(d.id)} className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-kant bg-flate text-left transition hover:border-kant-sterk hover:shadow-md focus-visible:outline-2">
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-kant/60">
                {d.filtype === "bilde" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/filer/${d.id}?thumb=1`} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-dempet">
                    <Ikon navn="dokumenter" storrelse={36} />
                    <span className="rounded bg-flate px-1.5 py-0.5 text-[10px] font-semibold tracking-wider">PDF</span>
                  </div>
                )}
              </div>
              <div className="space-y-0.5 p-3">
                <div className="truncate text-sm font-medium" title={d.navn}>{d.navn}</div>
                <div className="truncate text-xs text-dempet">{typeNavn(d.dokumenttype)} · {d.dokumentDato ? datoTekst(d.dokumentDato) : <span className="text-advarsel">mangler dato</span>}</div>
                {(d.leverandor || d.km != null) && <div className="truncate text-xs text-dempet">{[d.leverandor, d.km != null ? kmTekst(d.km) : null].filter(Boolean).join(" · ")}</div>}
                {d.kobling && <div className="truncate text-xs text-accent-lenke">{d.kobling.tekst}</div>}
              </div>
            </button>
          </li>
        ))}
      </ul>
      {idx >= 0 && (
        <Visning
          key={synlige[idx]!.id}
          d={synlige[idx]!}
          leverandorer={leverandorer}
          forrige={idx > 0 ? () => setAapen(synlige[idx - 1]!.id) : undefined}
          neste={idx < synlige.length - 1 ? () => setAapen(synlige[idx + 1]!.id) : undefined}
          lukk={() => setAapen(null)}
        />
      )}
    </div>
  );
}

function Visning({ d, leverandorer, forrige, neste, lukk }: { d: DokumentRad; leverandorer: string[]; forrige?: () => void; neste?: () => void; lukk: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [rediger, setRediger] = useState(false);
  const [lagret, setLagret] = useState(false);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  useEffect(() => {
    function tast(e: KeyboardEvent) {
      if (["SELECT", "INPUT"].includes((e.target as HTMLElement).tagName)) return;
      if (e.key === "ArrowLeft") forrige?.();
      if (e.key === "ArrowRight") neste?.();
    }
    window.addEventListener("keydown", tast);
    return () => window.removeEventListener("keydown", tast);
  }, [forrige, neste]);
  const url = `/api/filer/${d.id}`;
  return (
    <dialog
      ref={ref}
      onClose={lukk}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={d.navn}
      className="m-auto h-[min(90dvh,60rem)] w-[min(72rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-kant bg-flate p-0 text-tekst backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1 bg-black/40">
          {d.filtype === "pdf" ? (
            <iframe src={`${url}#view=FitH`} title={d.navn} className="h-full w-full bg-white" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={d.navn} className="h-full w-full object-contain" />
          )}
          {forrige && <button type="button" onClick={forrige} aria-label="Forrige dokument" className="absolute top-1/2 left-2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">‹</button>}
          {neste && <button type="button" onClick={neste} aria-label="Neste dokument" className="absolute top-1/2 right-2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">›</button>}
        </div>
        <aside className="flex max-h-[45%] w-full shrink-0 flex-col gap-4 overflow-y-auto border-t border-kant p-5 lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l">
          <div className="flex items-start justify-between gap-2">
            <h2 className="min-w-0 text-base font-semibold break-words">{d.navn}</h2>
            <button type="button" onClick={() => ref.current?.close()} aria-label="Lukk" className="-m-1 rounded p-2 text-dempet hover:text-tekst">×</button>
          </div>
          {rediger ? (
            <Redigering d={d} leverandorer={leverandorer} avbryt={() => setRediger(false)} ferdig={() => { setRediger(false); setLagret(true); router.refresh(); }} />
          ) : (
            <>
              <dl className="space-y-2 text-sm">
                <Rad k="Type">{typeNavn(d.dokumenttype)}</Rad>
                <Rad k="Dato">{d.dokumentDato ? datoTekst(d.dokumentDato) : "–"}</Rad>
                <Rad k="Km-stand">{d.km != null ? kmTekst(d.km) : "–"}</Rad>
                <Rad k="Leverandør">{d.leverandor ?? "–"}</Rad>
                {d.bil && <Rad k="Bil"><a href={d.bil.href} className="lenke">{d.bil.navn}</a></Rad>}
                {d.kobling && <Rad k="Koblet til"><a href={d.kobling.href} className="lenke">{d.kobling.tekst}</a></Rad>}
                <Rad k="Lastet opp">{d.datoTekst}</Rad>
                <Rad k="Fil"><span className="break-all">{d.originalnavn}</span> · {kb(d.storrelse)}</Rad>
              </dl>
              {d.kanRedigere && <button type="button" className="btn justify-center" onClick={() => { setRediger(true); setLagret(false); }}>Rediger opplysninger</button>}
              {lagret && <p role="status" className="text-xs text-ok">Lagret.</p>}
            </>
          )}
          <div className="mt-auto flex flex-col gap-2">
            <a href={url} target="_blank" rel="noopener" className="btn justify-center">Åpne i ny fane</a>
            <a href={`${url}?last=1`} className="btn justify-center">Last ned</a>
            {d.kanRedigere && (
              <form
                action={async (fd) => {
                  if (!window.confirm(`Slette «${d.navn}»? Dette kan ikke angres.`)) return;
                  await slettVedlegg(fd);
                  ref.current?.close();
                  router.refresh();
                }}
              >
                <input type="hidden" name="vehicle_id" value={d.vehicleId} />
                <input type="hidden" name="attachment_id" value={d.id} />
                <button className="w-full rounded-lg px-3 py-2 text-sm text-feil hover:bg-feil-flate">Slett dokument</button>
              </form>
            )}
          </div>
        </aside>
      </div>
    </dialog>
  );
}

function Redigering({ d, leverandorer, avbryt, ferdig }: { d: DokumentRad; leverandorer: string[]; avbryt: () => void; ferdig: () => void }) {
  // Tomme felt på et dokument som hører til en utgift forhåndsutfylles derfra; ingenting lagres før «Lagre»
  const forslag = d.dokumentDato == null && d.km == null && !d.leverandor ? d.forslag : null;
  const [type, setType] = useState(d.dokumenttype ?? "");
  const [dato, setDato] = useState(d.dokumentDato ?? forslag?.dato ?? "");
  const [feil, setFeil] = useState<string | null>(null);
  const [lagrer, setLagrer] = useState(false);
  const auto = dokumentNavn({ tittel: null, dokumenttype: type || null, dokumentDato: dato || null, originalnavn: d.originalnavn, regnr: d.regnr });
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setLagrer(true);
        const r = await lagreDokumentAction(fd);
        setLagrer(false);
        if (r.feil) setFeil(r.feil);
        else ferdig();
      }}
      className="space-y-3"
    >
      <input type="hidden" name="attachment_id" value={d.id} />
      {forslag && <p className="text-xs text-dempet">Forhåndsutfylt fra utgiften. Sjekk og trykk «Lagre».</p>}
      <label className="block"><span className="label">Type</span>
        <select name="dokumenttype" value={type} onChange={(e) => setType(e.target.value)} className="input w-full">
          <option value="">Uten type</option>
          {DOKUMENTTYPER.map((t) => <option key={t} value={t}>{DOKUMENTTYPE_NAVN[t]}</option>)}
        </select>
      </label>
      <label className="block"><span className="label">Dato</span>
        <input type="date" name="dokument_dato" value={dato} onChange={(e) => setDato(e.target.value)} className="input w-full" />
      </label>
      <label className="block"><span className="label">Km-stand</span>
        <input name="km" inputMode="numeric" defaultValue={d.km ?? forslag?.km ?? ""} className="input w-full" />
      </label>
      <label className="block"><span className="label">Leverandør</span>
        <input name="leverandor" list={`lev-${d.id}`} defaultValue={d.leverandor ?? forslag?.leverandor ?? ""} autoComplete="off" className="input w-full" />
        <datalist id={`lev-${d.id}`}>{leverandorer.map((l) => <option key={l} value={l} />)}</datalist>
      </label>
      <label className="block"><span className="label">Navn</span>
        <input name="tittel" defaultValue={d.tittel ?? ""} placeholder={auto} className="input w-full" />
        <span className="mt-1 block text-xs text-dempet">La stå tomt for automatisk navn.</span>
      </label>
      {feil && <p role="alert" className="text-sm text-feil">{feil}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={lagrer}>{lagrer ? "Lagrer …" : "Lagre"}</button>
        <button type="button" className="btn" onClick={avbryt}>Avbryt</button>
      </div>
    </form>
  );
}

function Rad({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-dempet">{k}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
