"use client";
import { Ikon, KategoriIkon } from "@/components/Ikon";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { lastOpp } from "@/lib/opplasting-klient";
import { Skjema, Send } from "@/components/Skjema";
import { DATO_PRESISJONER, KATEGORIER, KATEGORI_GRUPPE, KILDE_FORSLAG, REPARASJONSTYPER, REPARASJONSTYPE_NAVN, type DatoPresisjon, type Kategori, type Reparasjonstype } from "@/lib/kategorier";
import { KATEGORI_KORT, km as fmtKm, paaminnelseNavn } from "@/lib/format";
import type { Bilvalg } from "@/lib/data";
import { lagreOppforing } from "./actions";

export interface OppforingVerdier {
  id?: number;
  vehicle_id: number | null;
  dato: string;
  km: string;
  kategori: Kategori | "";
  belop: string;
  verksted: string;
  notat: string;
  dato_presisjon?: DatoPresisjon;
  kilde?: string;
  reparasjonstype?: Reparasjonstype | null;
}

const PRESISJON_TEKST: Record<DatoPresisjon, string> = {
  dag: "Eksakt dato",
  maaned: "Bare måned kjent",
  aar: "Bare år kjent",
  eierperiode: "Ukjent – en gang i eierperioden",
};

/** Kategorier der det er naturlig å foreslå å markere en påminnelse som utført. */
const PAAMINNELSE_FOR: Partial<Record<Kategori, string[]>> = {
  service: ["service"],
  eu_kontroll: ["eu_kontroll"],
  dekk: ["dekkskift", "dekkrotasjon"],
};

export function OppforingSkjema({
  start,
  biler,
  verksteder,
}: {
  start: OppforingVerdier;
  biler: Bilvalg[];
  verksteder: string[];
}) {
  const [bilId, setBilId] = useState<number | null>(start.vehicle_id);
  const [kategori, setKategori] = useState<Kategori | "">(start.kategori);
  const [reparasjonstype, setReparasjonstype] = useState<Reparasjonstype | "">(start.reparasjonstype ?? "");
  const [presisjon, setPresisjon] = useState<DatoPresisjon>(start.dato_presisjon ?? "dag");
  const [filer, setFiler] = useState<{ kamera: File[]; valgt: File[] }>({ kamera: [], valgt: [] });
  const [opplasting, setOpplasting] = useState<string | null>(null);
  const [opplastingFeil, setOpplastingFeil] = useState<{ tekst: string; entryId: number } | null>(null);
  const router = useRouter();
  const bil = biler.find((b) => b.id === bilId);
  const aktive = biler.filter((b) => b.aktiv);
  const solgte = biler.filter((b) => !b.aktiv);
  const relevante = !start.id && kategori ? (bil?.paaminnelser ?? []).filter((p) => PAAMINNELSE_FOR[kategori]?.includes(p.type)) : [];
  const alleFiler = [...filer.kamera, ...filer.valgt];
  const forStor = alleFiler.filter((f) => f.size > 15 * 1024 * 1024);

  return (
    <Skjema
      action={lagreOppforing}
      className="flex flex-col gap-5"
      onSuksess={async (svar) => {
        const entryId = svar.data?.entryId;
        const vid = svar.data?.vehicleId;
        if (!entryId || !vid) return;
        if (alleFiler.length) {
          setOpplasting("Laster opp vedlegg …");
          const r = await lastOpp(alleFiler, { vehicleId: vid, entryId });
          if (!r.ok) {
            setOpplasting(null);
            setOpplastingFeil({ tekst: r.feil ?? "Opplastingen feilet.", entryId });
            return;
          }
        }
        router.push(`/biler/${vid}`);
        router.refresh();
      }}
    >
      {start.id && <input type="hidden" name="id" value={start.id} />}

      <div>
        <label className="label" htmlFor="vehicle_id">
          Bil
        </label>
        <select
          id="vehicle_id"
          name="vehicle_id"
          required
          value={bilId ?? ""}
          onChange={(e) => setBilId(Number(e.target.value) || null)}
          disabled={Boolean(start.id)}
          className="input"
        >
          <option value="">Velg bil …</option>
          {aktive.map((b) => (
            <option key={b.id} value={b.id}>
              {b.merke} {b.modell} ({b.regnr})
            </option>
          ))}
          {solgte.length > 0 && (
            <optgroup label="Solgte">
              {solgte.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.merke} {b.modell} ({b.regnr})
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {start.id && <input type="hidden" name="vehicle_id" value={start.vehicle_id ?? ""} />}
      </div>

      <fieldset className="space-y-3">
        <legend className="label">Kategori</legend>
        {(
          [
            ["hendelse", "Hendelser", "Verksted, dekk, kontroll"],
            ["lopende", "Løpende", "Forsikring, bompenger, parkering, lading"],
          ] as const
        ).map(([gruppe, navn, tekst]) => (
          <div key={gruppe} className="space-y-1.5">
            <div className="flex items-baseline gap-2 text-xs text-dempet">
              <span className="font-semibold tracking-wide uppercase">{navn}</span>
              <span>{tekst}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {KATEGORIER.filter((k) => KATEGORI_GRUPPE[k] === gruppe).map((k) => (
                <label
                  key={k}
                  className={`flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2.5 text-center text-xs font-medium select-none ${
                    kategori === k ? "border-accent bg-accent-mykt text-tekst ring-2 ring-accent/40" : "border-kant-sterk bg-flate"
                  }`}
                >
                  <input type="radio" name="kategori" value={k} checked={kategori === k} onChange={() => setKategori(k)} className="sr-only" required />
                  <KategoriIkon kategori={k} />
                  {KATEGORI_KORT[k]}
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      {kategori === "reparasjon" && (
        <fieldset>
          <legend className="label">
            Hva ble reparert? <span className="font-normal muted">(valgfritt)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {(["", ...REPARASJONSTYPER] as const).map((t) => (
              <label
                key={t}
                className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 py-2 text-sm font-medium select-none has-focus-visible:outline-2 has-focus-visible:outline-accent ${
                  reparasjonstype === t ? "border-accent bg-accent-mykt text-tekst ring-2 ring-accent/40" : "border-kant-sterk bg-flate"
                }`}
              >
                <input type="radio" name="reparasjonstype" value={t} checked={reparasjonstype === t} onChange={() => setReparasjonstype(t)} className="sr-only" />
                {t ? REPARASJONSTYPE_NAVN[t] : "Ikke valgt"}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="belop">
            Beløp (kr)
          </label>
          <input id="belop" name="belop" defaultValue={start.belop} inputMode="decimal" required placeholder="0" className="input text-lg" autoComplete="off" />
        </div>
        <div>
          <label className="label" htmlFor="dato">
            Dato
          </label>
          <input
            id="dato"
            name="dato"
            type="date"
            defaultValue={start.dato}
            required={presisjon !== "eierperiode"}
            disabled={presisjon === "eierperiode"}
            className="input"
          />
          <select
            name="dato_presisjon"
            value={presisjon}
            onChange={(e) => setPresisjon(e.target.value as DatoPresisjon)}
            className="mt-1 w-full bg-transparent text-xs muted"
            aria-label="Hvor sikker er datoen?"
          >
            {DATO_PRESISJONER.map((p) => (
              <option key={p} value={p}>
                {PRESISJON_TEKST[p]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="km">
            Km-stand
          </label>
          <input id="km" name="km" defaultValue={start.km} inputMode="numeric" placeholder={bil?.sisteKm != null ? String(bil.sisteKm) : ""} className="input" autoComplete="off" />
          {bil?.sisteKm != null && <span className="hint">Siste: {fmtKm(bil.sisteKm)}</span>}
        </div>
      </div>

      <div>
        <label className="label" htmlFor="verksted">
          Verksted / butikk
        </label>
        <input id="verksted" name="verksted" list="verksted-liste" defaultValue={start.verksted} className="input" autoComplete="off" />
        <datalist id="verksted-liste">
          {verksteder.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </div>

      <div>
        <label className="label" htmlFor="notat">
          Notat
        </label>
        <textarea id="notat" name="notat" rows={2} defaultValue={start.notat} className="input" />
      </div>

      <div>
        <label className="label" htmlFor="kilde">
          Kilde <span className="font-normal muted">(valgfritt)</span>
        </label>
        <input id="kilde" name="kilde" list="kilde-liste" defaultValue={start.kilde} className="input" placeholder="faktura, kvittering, regneark …" autoComplete="off" />
        <datalist id="kilde-liste">
          {KILDE_FORSLAG.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
      </div>

      {relevante.length > 0 && (
        <fieldset className="rounded-lg border border-kant p-3">
          <legend className="px-1 text-sm font-medium">Påminnelser</legend>
          {relevante.map((p) => (
            <label key={p.id} className="flex items-center gap-2 py-1 text-sm">
              <input type="checkbox" name="utfort" value={p.id} defaultChecked className="h-4 w-4" />
              Marker «{paaminnelseNavn(p.type)}» som utført denne datoen{bil?.sisteKm != null ? " og km-standen" : ""}
            </label>
          ))}
        </fieldset>
      )}

      <div>
        <span className="label">Kvittering / bilder</span>
        <div className="flex flex-wrap gap-2">
          <label className="btn cursor-pointer">
            <Ikon navn="kamera" storrelse={16} /> Ta bilde
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => setFiler((x) => ({ ...x, kamera: [...(e.target.files ?? [])] }))}
            />
          </label>
          <label className="btn cursor-pointer">
            <Ikon navn="vedlegg" storrelse={16} /> Velg filer
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
              multiple
              className="sr-only"
              onChange={(e) => setFiler((x) => ({ ...x, valgt: [...(e.target.files ?? [])] }))}
            />
          </label>
        </div>
        {alleFiler.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-sm muted">
            {alleFiler.map((f, i) => (
              <li key={i} className={f.size > 15 * 1024 * 1024 ? "text-feil" : ""}>
                {f.name} ({(f.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB)
              </li>
            ))}
          </ul>
        )}
        {forStor.length > 0 && <p className="mt-1 text-sm text-feil">Maks 15 MB per fil.</p>}
        <span className="hint">JPEG, PNG, WebP, HEIC eller PDF, maks 15 MB per fil.</span>
      </div>

      <div className="sticky bottom-0 -mx-4 border-t border-kant bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {opplastingFeil && (
          <p role="alert" className="mb-2 rounded-lg bg-feil-flate p-2 text-sm text-feil">
            Oppføringen er lagret, men vedleggene ble ikke lastet opp: {opplastingFeil.tekst}{" "}
            <a className="underline" href={`/oppforing/${opplastingFeil.entryId}/rediger`}>
              Prøv igjen
            </a>
          </p>
        )}
        <Send className="btn-primary w-full py-3 text-base sm:w-auto">{opplasting ?? (start.id ? "Lagre endringer" : "Lagre oppføring")}</Send>
      </div>
    </Skjema>
  );
}
