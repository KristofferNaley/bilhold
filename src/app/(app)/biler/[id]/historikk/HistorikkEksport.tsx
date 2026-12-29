"use client";
import { useState } from "react";
import { kr } from "@/lib/format";
import { alleDokumenter, type HistorikkModell } from "@/lib/historikk-modell";

/** Vanlig GET-skjema, så nettleseren laster ned filen med navnet fra serveren. */
export function HistorikkEksport({ modell, filnavn, belopFraStart }: { modell: HistorikkModell; filnavn: string; belopFraStart: boolean }) {
  const dokumenter = alleDokumenter(modell);
  const standard = () => new Set(dokumenter.filter((d) => d.standard).map((d) => d.id));
  const [medBelop, setMedBelop] = useState(belopFraStart);
  const [valgte, setValgte] = useState(standard);
  const bytt = (id: number) =>
    setValgte((v) => {
      const ny = new Set(v);
      if (!ny.delete(id)) ny.add(id);
      return ny;
    });
  const snarvei = "py-1 text-sm lenke";

  return (
    <form action={`/api/historikk/${modell.bilId}`} method="get" className="space-y-6">
      {!medBelop && <input type="hidden" name="belop" value="0" />}
      <section aria-label="Innhold i PDF-en" className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 py-1 text-sm font-medium">
            <input type="checkbox" className="size-5 accent-accent" checked={medBelop} onChange={(e) => setMedBelop(e.target.checked)} />
            Vis beløp
          </label>
          <button type="submit" className="btn-primary">Last ned PDF</button>
        </div>
        {dokumenter.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span aria-live="polite" className="font-medium">{valgte.size} av {dokumenter.length} vedlegg følger med</span>
            <button type="button" className={snarvei} onClick={() => setValgte(new Set(dokumenter.map((d) => d.id)))}>Velg alle</button>
            <button type="button" className={snarvei} onClick={() => setValgte(new Set())}>Velg ingen</button>
            <button type="button" className={snarvei} onClick={() => setValgte(standard())}>Tilbakestill</button>
          </div>
        )}
        {!medBelop && (
          <p className="rounded-lg bg-advarsel-flate p-3 text-sm text-advarsel">
            Beløpskolonnen er skjult, men beløp kan fortsatt stå i notatene{valgte.size > 0 && " og i vedleggene du har valgt"}.
          </p>
        )}
        <p className="text-xs break-words text-dempet">Filen heter «{filnavn}». Vedleggene legges bakerst, i samme rekkefølge som under.</p>
      </section>

      <section aria-label="Bilinfo">
        <h2 className="mb-2 text-lg font-semibold">Bilinfo</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          {modell.info.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-dempet">{k}</dt>
              <dd className="font-medium break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {modell.grupper.map((g) => (
        <section key={g.navn} aria-label={g.navn}>
          <h2 className="mb-1 text-lg font-semibold">{g.navn} <span className="text-sm font-normal text-dempet">({g.linjer.length})</span></h2>
          <ul className="divide-y divide-kant border-t border-kant text-sm">
            {g.linjer.map((l) => (
              <li key={l.id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[11rem_1fr_auto]">
                <div className="flex gap-3 tabular-nums sm:justify-between">
                  <span>{l.dato}</span>
                  {l.km && <span className="text-dempet sm:text-tekst">{l.km}</span>}
                </div>
                <div className="col-span-2 row-start-2 min-w-0 space-y-1.5 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                  <p className="break-words whitespace-pre-line">
                    {l.kategori && <span className="font-medium">{l.kategori}{(l.hva || l.hvor) && ". "}</span>}
                    {l.hva}
                    {l.hvor && <span className="text-dempet">{l.hva ? " · " : ""}{l.hvor}</span>}
                    {!l.kategori && !l.hva && !l.hvor && "–"}
                  </p>
                  {l.dokumenter.map((d) => (
                    <div key={d.id} className="flex items-center gap-3">
                      <label className="flex min-w-0 items-center gap-2 py-1">
                        <input type="checkbox" name="vedlegg" value={d.id} className="size-5 shrink-0 accent-accent" checked={valgte.has(d.id)} onChange={() => bytt(d.id)} />
                        <span className="min-w-0 break-words">
                          <span className="sr-only">Ta med vedlegg: </span>
                          {d.navn} <span className="text-dempet">({d.filtype === "pdf" ? "PDF" : "bilde"})</span>
                        </span>
                      </label>
                      <a href={`/api/filer/${d.id}`} target="_blank" rel="noreferrer" className="lenke shrink-0 py-1">Vis<span className="sr-only"> {d.navn}</span></a>
                    </div>
                  ))}
                </div>
                {medBelop && l.belop != null && <span className="text-right whitespace-nowrap tabular-nums sm:col-start-3">{kr(l.belop)}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {modell.grupper.length === 0 && <p className="text-sm text-dempet">Ingen hendelser er registrert.</p>}

      {modell.kmTekst && (
        <section aria-label="Km-avlesninger">
          <h2 className="mb-2 text-lg font-semibold">Km-avlesninger</h2>
          <p className="text-sm">{modell.kmTekst}</p>
        </section>
      )}
    </form>
  );
}
