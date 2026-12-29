"use client";
import { useState } from "react";
import { Skjema, Send } from "@/components/Skjema";
import { lagreBil } from "./actions";
import type { SvvUttrekk } from "@/lib/svv/extract";

export interface BilVerdier {
  id?: number;
  regnr: string;
  merke: string;
  modell: string;
  aarsmodell: string;
  drivstofftype: string;
  kjopsdato: string;
  kjopspris: string;
  omregistreringsavgift: string;
  start_km: string;
  salgsdato: string;
  salgspris: string;
  slutt_km: string;
  notat: string;
  start_km_anslag: boolean;
  slutt_km_anslag: boolean;
  selger: string;
  kjoper: string;
  bruktimportert: "" | "ja" | "nei";
  tilbehor: string;
  serviceavtale: string;
  tidligere_skader: string;
  avslutning: "solgt" | "vraket";
}

export const TOM_BIL: BilVerdier = {
  regnr: "", merke: "", modell: "", aarsmodell: "", drivstofftype: "", kjopsdato: "", kjopspris: "", omregistreringsavgift: "", start_km: "",
  salgsdato: "", salgspris: "", slutt_km: "", notat: "", start_km_anslag: false, slutt_km_anslag: false,
  selger: "", kjoper: "", bruktimportert: "", tilbehor: "", serviceavtale: "", tidligere_skader: "", avslutning: "solgt",
};

const DRIVSTOFF = ["Bensin", "Diesel", "Elektrisk", "Bensin / Elektrisk", "Diesel / Elektrisk", "Hydrogen", "Gass"];

export function BilSkjema({ start, svvAktiv }: { start: BilVerdier; svvAktiv: boolean }) {
  const [v, setV] = useState(start);
  const [svvRegnr, setSvvRegnr] = useState<string | null>(null);
  const [svvMelding, setSvvMelding] = useState<{ ok: boolean; tekst: string } | null>(null);
  const [henter, setHenter] = useState(false);
  const [solgt, setSolgt] = useState(Boolean(start.salgsdato) || start.avslutning === "vraket");

  const sett = (k: keyof BilVerdier) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((x) => ({ ...x, [k]: e.target.value }));

  async function hentSvv() {
    setHenter(true);
    setSvvMelding(null);
    try {
      const res = await fetch("/api/svv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regnr: v.regnr }),
      });
      const data = (await res.json()) as { ok: boolean; melding?: string; regnr?: string; uttrekk?: SvvUttrekk };
      if (!data.ok || !data.uttrekk) {
        setSvvMelding({ ok: false, tekst: data.melding ?? "Oppslaget feilet." });
        return;
      }
      const u = data.uttrekk;
      setV((x) => ({
        ...x,
        regnr: data.regnr ?? x.regnr,
        merke: u.merke ? tittel(u.merke) : x.merke,
        modell: u.modell ?? x.modell,
        aarsmodell: u.aarsmodell ? String(u.aarsmodell) : x.aarsmodell,
        drivstofftype: u.drivstofftype ?? x.drivstofftype,
        kjopsdato: x.kjopsdato || u.foreslattKjopsdato || "",
      }));
      setSvvRegnr(data.regnr ?? null);
      const deler = [
        "Fylte inn merke, modell, årsmodell og drivstoff.",
        u.foreslattKjopsdato && !v.kjopsdato ? "Kjøpsdato er foreslått fra siste eierskifte – sjekk at den stemmer." : null,
        "Årsmodell er året for første registrering; SVV oppgir ikke årsmodell.",
      ].filter(Boolean);
      setSvvMelding({ ok: true, tekst: deler.join(" ") });
    } catch {
      setSvvMelding({ ok: false, tekst: "Fikk ikke kontakt med serveren." });
    } finally {
      setHenter(false);
    }
  }

  return (
    <Skjema action={lagreBil} className="space-y-5">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {svvRegnr && <input type="hidden" name="svv" value={svvRegnr} />}

      <section className="card space-y-4">
        <div>
          <label className="label" htmlFor="regnr">
            Registreringsnummer
          </label>
          <div className="flex gap-2">
            <input
              id="regnr"
              name="regnr"
              value={v.regnr}
              onChange={sett("regnr")}
              required
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="EB 12345"
              className="input uppercase"
            />
            {svvAktiv && !v.id && (
              <button type="button" onClick={hentSvv} disabled={henter || v.regnr.trim().length < 2} className="btn shrink-0">
                {henter ? "Henter …" : "Hent fra Statens vegvesen"}
              </button>
            )}
          </div>
          {!svvAktiv && !v.id && <span className="hint">SVV-oppslag er ikke satt opp. Fyll inn manuelt.</span>}
          {svvMelding && (
            <p className={`mt-2 text-sm ${svvMelding.ok ? "text-ok" : "text-feil"}`}>
              {svvMelding.tekst}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Felt label="Merke" name="merke" value={v.merke} onChange={sett("merke")} required />
          <Felt label="Modell" name="modell" value={v.modell} onChange={sett("modell")} required />
          <Felt label="Årsmodell" name="aarsmodell" value={v.aarsmodell} onChange={sett("aarsmodell")} inputMode="numeric" placeholder="2021" />
          <div>
            <label className="label" htmlFor="drivstofftype">
              Drivstoff
            </label>
            <input id="drivstofftype" name="drivstofftype" list="drivstoff-liste" value={v.drivstofftype} onChange={sett("drivstofftype")} className="input" />
            <datalist id="drivstoff-liste">
              {DRIVSTOFF.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
        </div>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="h2">Kjøp</h2>
          <p className="text-xs muted">Kan stå tomt for eldre biler. Det som mangler vises som «ikke beregnet».</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Felt label="Kjøpsdato" name="kjopsdato" type="date" value={v.kjopsdato} onChange={sett("kjopsdato")} />
          <Felt label="Kjøpspris (kr)" name="kjopspris" value={v.kjopspris} onChange={sett("kjopspris")} inputMode="decimal" placeholder="389 000" />
          <div>
            <Felt label="Omregistreringsavgift (kr)" name="omregistreringsavgift" value={v.omregistreringsavgift} onChange={sett("omregistreringsavgift")} inputMode="decimal" />
            <span className="hint">Ligger den i kjøpsprisen, trekk den fra der, eller la dette feltet stå tomt.</span>
          </div>
          <div>
            <Felt label="Km ved kjøp" name="start_km" value={v.start_km} onChange={sett("start_km")} inputMode="numeric" placeholder="28 400" />
            <Avkrysning name="start_km_anslag" checked={v.start_km_anslag} onChange={(c) => setV((x) => ({ ...x, start_km_anslag: c }))}>
              Anslått
            </Avkrysning>
          </div>
        </div>
      </section>

      <section className="card space-y-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="solgt" value="1" checked={solgt} onChange={(e) => setSolgt(e.target.checked)} className="h-4 w-4" />
          <span className="font-medium">Eierskapet er avsluttet (solgt eller vraket)</span>
        </label>
        {solgt && (
          <div className="flex gap-4 text-sm">
            {(["solgt", "vraket"] as const).map((a) => (
              <label key={a} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="avslutning"
                  value={a}
                  checked={v.avslutning === a}
                  onChange={() => setV((x) => ({ ...x, avslutning: a }))}
                  className="h-4 w-4"
                />
                {a === "solgt" ? "Solgt" : "Vraket"}
              </label>
            ))}
          </div>
        )}
        {solgt && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Felt label={v.avslutning === "vraket" ? "Vrakdato" : "Salgsdato"} name="salgsdato" type="date" value={v.salgsdato} onChange={sett("salgsdato")} required />
            <Felt
              label={v.avslutning === "vraket" ? "Vrakpant (kr)" : "Salgspris (kr)"}
              name="salgspris"
              value={v.salgspris}
              onChange={sett("salgspris")}
              inputMode="decimal"
              placeholder={v.avslutning === "vraket" ? "3 000" : undefined}
            />
            <div>
              <Felt label="Km ved salg" name="slutt_km" value={v.slutt_km} onChange={sett("slutt_km")} inputMode="numeric" />
              <Avkrysning name="slutt_km_anslag" checked={v.slutt_km_anslag} onChange={(c) => setV((x) => ({ ...x, slutt_km_anslag: c }))}>
                Anslått
              </Avkrysning>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <label className="label" htmlFor="notat">
          Notat
        </label>
        <textarea id="notat" name="notat" rows={3} value={v.notat} onChange={sett("notat")} className="input" />
      </section>

      <details className="card" open={Boolean(v.selger || v.kjoper || v.tilbehor || v.serviceavtale || v.tidligere_skader || v.bruktimportert)}>
        <summary className="cursor-pointer font-medium">Kontrakt og historikk</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Felt label="Kjøpt fra (selger)" name="selger" value={v.selger} onChange={sett("selger")} placeholder="Forhandler eller privat" />
          <Felt label="Solgt til (kjøper)" name="kjoper" value={v.kjoper} onChange={sett("kjoper")} />
          <div>
            <label className="label" htmlFor="bruktimportert">
              Bruktimportert
            </label>
            <select
              id="bruktimportert"
              name="bruktimportert"
              value={v.bruktimportert}
              onChange={(e) => setV((x) => ({ ...x, bruktimportert: e.target.value as BilVerdier["bruktimportert"] }))}
              className="input"
            >
              <option value="">Ukjent</option>
              <option value="nei">Nei</option>
              <option value="ja">Ja</option>
            </select>
          </div>
          <Felt label="Serviceavtale" name="serviceavtale" value={v.serviceavtale} onChange={sett("serviceavtale")} placeholder="F.eks. Møller, 3 år / 45 000 km" />
          <div className="sm:col-span-2">
            <label className="label" htmlFor="tilbehor">
              Tilbehør som fulgte med
            </label>
            <textarea id="tilbehor" name="tilbehor" rows={2} value={v.tilbehor} onChange={sett("tilbehor")} className="input" placeholder="Vinterhjul, ladekabler …" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="tidligere_skader">
              Tidligere skader
            </label>
            <textarea id="tidligere_skader" name="tidligere_skader" rows={2} value={v.tidligere_skader} onChange={sett("tidligere_skader")} className="input" />
          </div>
        </div>
      </details>

      <div className="flex gap-2">
        <Send>{v.id ? "Lagre endringer" : "Opprett bil"}</Send>
      </div>
    </Skjema>
  );
}

function Avkrysning({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: (c: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="mt-1.5 flex items-center gap-1.5 text-xs muted">
      <input type="checkbox" name={name} value="1" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5" />
      {children}
    </label>
  );
}

function Felt(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string }) {
  const { label, ...rest } = props;
  return (
    <div>
      <label className="label" htmlFor={rest.name}>
        {label}
      </label>
      <input id={rest.name} className="input" {...rest} />
    </div>
  );
}

/** "VOLKSWAGEN" → "Volkswagen", men "BMW" beholdes. */
function tittel(s: string): string {
  if (s.length <= 3) return s;
  return s
    .toLowerCase()
    .split(/(\s|-)/)
    .map((w) => (w.length > 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join("");
}
