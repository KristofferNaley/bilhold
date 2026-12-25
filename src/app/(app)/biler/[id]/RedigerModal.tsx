"use client";
/**
 * «Rediger bil»: modal med fire seksjoner. Alle seksjoner ligger i ett skjema, så «Lagre endringer» lagrer alt.
 * Lukkes med Esc og ×; fokus holdes inni dialogen; ulagrede endringer gir en advarsel.
 */
import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BILFARGER, type BilfargeId } from "@/lib/kategorier";
import { lastOpp } from "@/lib/opplasting-klient";
import { Feilmelding } from "@/components/ui";
import type { SkjemaState } from "@/components/Skjema";
import { lagreBilModal, slettBilModal } from "./modal-actions";

export type Seksjon = "grunndata" | "kjop" | "forsikring" | "visning";
const SEKSJONER: { id: Seksjon; tittel: string }[] = [
  { id: "grunndata", tittel: "Grunndata" },
  { id: "kjop", tittel: "Kjøp og salg" },
  { id: "forsikring", tittel: "Forsikring" },
  { id: "visning", tittel: "Bilde og visning" },
];
const KM_GRENSER = [8000, 12000, 16000, 20000, 25000, 30000, 40000];
type Kilde = { kilde: "svv" | "manuell"; tidspunkt: string };

export interface BilModalData {
  id: number;
  regnr: string;
  merke: string;
  modell: string;
  aarsmodell: string;
  drivstofftype: string;
  kallenavn: string;
  euFrist: string;
  feltKilder: Record<string, Kilde>;
  kjopsdato: string;
  kjopspris: string;
  startKm: string;
  selger: string;
  status: "aktiv" | "solgt" | "vraket";
  salgsdato: string;
  salgspris: string;
  sluttKm: string;
  selskap: string;
  premie: string;
  kmGrense: number | null;
  forsikringStartKm: number | null;
  egenandel: string;
  fornyelse: string;
  betaling: string;
  harForsikringPost: boolean;
  erAktivBil: boolean;
  farge: string;
  hovedbildeId: number | null;
  kanSlette: boolean;
  vin: string;
  fokusX: number;
  fokusY: number;
}

const fokuserbare = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Hvilken fane en feilmelding fra tjenesten hører til, så brukeren ser hvor feilen er. */
function seksjonForFeil(m: string): Seksjon | null {
  if (/premie|fornyelse|egenandel|km-grense|start av avtalen|fast kostnad|betaling/i.test(m)) return "forsikring";
  if (/salg|vrak|kjøp|status|km ved|selger/i.test(m)) return "kjop";
  if (/farge|fokus|bilde/i.test(m)) return "visning";
  if (/regnr|registrering|merke|modell|årsmodell|vin|understell|eu-frist|kallenavn/i.test(m)) return "grunndata";
  return null;
}

/** Ugyldige felt i skjemaet, gruppert på fane. Hvert felt ligger i en <section data-seksjon>. */
function ugyldigePerSeksjon(form: HTMLFormElement): Map<Seksjon, HTMLElement[]> {
  const m = new Map<Seksjon, HTMLElement[]>();
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.willValidate || el.checkValidity()) continue;
    const sek = el.closest<HTMLElement>("[data-seksjon]")?.dataset.seksjon as Seksjon | undefined;
    if (sek) m.set(sek, [...(m.get(sek) ?? []), el]);
  }
  return m;
}

const fmtTid = (iso: string) => new Date(iso).toLocaleString("nb-NO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Bildet med et fokuspunkt som kan dras. Viser nøyaktig det utsnittet (4:3) som brukes ellers i appen. */
function FokusBilde({ id, x, y, onChange }: { id: number; x: number; y: number; onChange: (x: number, y: number) => void }) {
  const ramme = useRef<HTMLDivElement>(null);
  const bilde = useRef<HTMLImageElement>(null);
  const start = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const klem = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  function flytt(e: React.PointerEvent) {
    const st = start.current, r = ramme.current, im = bilde.current;
    if (!st || !r || !im || !im.naturalWidth) return;
    const fw = r.clientWidth, fh = r.clientHeight;
    const skala = Math.max(fw / im.naturalWidth, fh / im.naturalHeight);
    const overX = im.naturalWidth * skala - fw, overY = im.naturalHeight * skala - fh;
    onChange(overX > 1 ? klem(st.x - ((e.clientX - st.px) / overX) * 100) : st.x, overY > 1 ? klem(st.y - ((e.clientY - st.py) / overY) * 100) : st.y);
  }
  return (
    <div
      ref={ramme}
      tabIndex={0}
      role="group"
      aria-label="Bildeutsnitt. Dra bildet, eller bruk piltastene, for å velge hva som vises."
      className="aspect-[4/3] w-64 cursor-grab touch-none overflow-hidden rounded-lg bg-kant outline-offset-2 active:cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { px: e.clientX, py: e.clientY, x, y };
      }}
      onPointerMove={flytt}
      onPointerUp={() => (start.current = null)}
      onKeyDown={(e) => {
        const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
        if (!d) return;
        e.preventDefault();
        onChange(klem(x + d[0]!), klem(y + d[1]!));
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={bilde} src={`/api/filer/${id}?thumb=1`} alt="" draggable={false} className="h-full w-full object-cover select-none" style={{ objectPosition: `${x}% ${y}%` }} />
    </div>
  );
}

export function RedigerModal({ bil, start, svvAktiv }: { bil: BilModalData; start: Seksjon; svvAktiv: boolean }) {
  const router = useRouter();
  const sti = usePathname();
  const params = useSearchParams();
  const dialog = useRef<HTMLDivElement>(null);
  const skjema = useRef<HTMLFormElement>(null);
  const opprinneligFokus = useRef<Element | null>(null);
  const forste = useRef<string | null>(null);
  const [seksjon, setSeksjon] = useState<Seksjon>(start);
  const [feilSeksjoner, setFeilSeksjoner] = useState<Seksjon[]>([]);
  const [status, setStatus] = useState(bil.status);
  const [kilder, setKilder] = useState<Record<string, Kilde>>(bil.feltKilder);
  const [grenseValg, setGrenseValg] = useState(bil.kmGrense == null ? "" : KM_GRENSER.includes(bil.kmGrense) ? String(bil.kmGrense) : "egen");
  const [egenGrense, setEgenGrense] = useState(bil.kmGrense && !KM_GRENSER.includes(bil.kmGrense) ? String(bil.kmGrense) : "");
  const [avtaleStartKm, setAvtaleStartKm] = useState(bil.forsikringStartKm == null ? "" : String(bil.forsikringStartKm));
  const [farge, setFarge] = useState(bil.farge);
  const [svv, setSvv] = useState<{ laster: boolean; feil?: string; ok?: string }>({ laster: false });
  const [fokus, setFokus] = useState({ x: bil.fokusX, y: bil.fokusY });
  const [bildeStatus, setBildeStatus] = useState<{ laster: boolean; feil?: string; ok?: string }>({ laster: false });
  const [bekreftSlett, setBekreftSlett] = useState(false);
  const [regnrBekreft, setRegnrBekreft] = useState("");
  const [skitten, setSkitten] = useState(false);

  const lukkUtenSpoersmal = useCallback(() => {
    // Fjern bare «rediger» fra adressen, så fanen og filteret blir stående
    const p = new URLSearchParams(params.toString());
    p.delete("rediger");
    p.delete("vrak");
    router.replace(p.size ? `${sti}?${p}` : sti, { scroll: false });
    router.refresh();
  }, [router, sti, params]);

  const forsokLukk = useCallback(() => {
    if (skitten && !window.confirm("Du har ulagrede endringer. Vil du forkaste dem?")) return;
    lukkUtenSpoersmal();
  }, [skitten, lukkUtenSpoersmal]);

  const [lagreState, lagreAction, lagrer] = useActionState(async (_p: SkjemaState, fd: FormData) => {
    const r = await lagreBilModal(null, fd);
    if (r?.feil) {
      const sek = seksjonForFeil(r.feil);
      if (sek) {
        setFeilSeksjoner([sek]);
        setSeksjon(sek);
      }
    }
    if (r?.ok) {
      setSkitten(false);
      forste.current = null;
      lukkUtenSpoersmal();
    }
    return r;
  }, null);
  const [slettState, slettAction, sletter] = useActionState(async (_p: SkjemaState, fd: FormData) => {
    const r = await slettBilModal(null, fd);
    if (r?.ok) {
      setSkitten(false);
      window.location.assign("/");
    }
    return r;
  }, null);

  // Fokus, rulling og tastatur
  useEffect(() => {
    opprinneligFokus.current = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, button")?.focus();
    return () => {
      document.body.style.overflow = overflow;
      (opprinneligFokus.current as HTMLElement | null)?.focus?.();
    };
  }, []);
  useEffect(() => {
    function tast(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        forsokLukk();
        return;
      }
      if (e.key !== "Tab" || !dialog.current) return;
      const liste = [...dialog.current.querySelectorAll<HTMLElement>(fokuserbare)].filter((el) => el.offsetParent !== null);
      if (liste.length === 0) return;
      const foerste = liste[0]!;
      const siste = liste[liste.length - 1]!;
      if (e.shiftKey && document.activeElement === foerste) {
        e.preventDefault();
        siste.focus();
      } else if (!e.shiftKey && (document.activeElement === siste || !dialog.current.contains(document.activeElement))) {
        e.preventDefault();
        foerste.focus();
      }
    }
    document.addEventListener("keydown", tast);
    return () => document.removeEventListener("keydown", tast);
  }, [forsokLukk]);
  // Advarsel ved lukking av fanen med ulagrede endringer
  useEffect(() => {
    if (!skitten) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [skitten]);

  const ogsaaDirty = () => {
    const form = skjema.current;
    if (!form) return;
    const naa = JSON.stringify([...new FormData(form).entries()].filter(([, v]) => typeof v === "string"));
    if (forste.current == null) forste.current = naa;
    setSkitten(naa !== forste.current);
  };
  useEffect(() => {
    // Ta øyeblikksbilde av utgangspunktet etter første render
    const t = setTimeout(() => {
      const form = skjema.current;
      if (form && forste.current == null) forste.current = JSON.stringify([...new FormData(form).entries()].filter(([, v]) => typeof v === "string"));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  function merkManuell(felt: string) {
    setKilder((k) => (k[felt]?.kilde === "svv" ? { ...k, [felt]: { kilde: "manuell", tidspunkt: new Date().toISOString() } } : k));
  }

  async function hentSvv() {
    const form = skjema.current!;
    const regnr = (form.elements.namedItem("regnr") as HTMLInputElement).value;
    setSvv({ laster: true });
    try {
      const res = await fetch("/api/svv", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ regnr }) });
      const d = (await res.json()) as { ok: boolean; melding?: string; uttrekk?: { merke: string | null; modell: string | null; aarsmodell: number | null; drivstofftype: string | null; euFrist: string | null } };
      if (!d.ok || !d.uttrekk) {
        setSvv({ laster: false, feil: d.melding ?? "Oppslaget feilet." });
        return;
      }
      const u = d.uttrekk;
      const nå = new Date().toISOString();
      const sett = (navn: string, v: string | number | null) => {
        if (v == null || v === "") return false;
        const el = form.elements.namedItem(navn) as HTMLInputElement;
        el.value = String(v);
        return true;
      };
      const fylt: Record<string, Kilde> = {};
      for (const [navn, verdi] of [["merke", u.merke], ["modell", u.modell], ["aarsmodell", u.aarsmodell], ["drivstofftype", u.drivstofftype], ["eu_frist", u.euFrist]] as const) {
        if (sett(navn, verdi)) fylt[navn] = { kilde: "svv", tidspunkt: nå };
      }
      setKilder((k) => ({ ...k, ...fylt }));
      setSvv({ laster: false, ok: `Fylte ut ${Object.keys(fylt).length} felt fra Statens vegvesen.` });
      ogsaaDirty();
    } catch {
      setSvv({ laster: false, feil: "Fikk ikke kontakt med serveren." });
    }
  }

  async function byttBilde(fil: File) {
    setBildeStatus({ laster: true });
    const r = await lastOpp([fil], { vehicleId: bil.id, formaal: "hovedbilde" });
    if (!r.ok) {
      setBildeStatus({ laster: false, feil: r.feil ?? "Opplastingen feilet." });
      return;
    }
    setFokus({ x: 50, y: 50 });
    setBildeStatus({ laster: false, ok: "Bildet er byttet. Dra i bildet for å velge utsnitt, og trykk Lagre." });
    ogsaaDirty();
    router.refresh();
  }

  const merke = (felt: string) => {
    const k = kilder[felt];
    if (!k) return null;
    return k.kilde === "svv" ? (
      <span className="ml-2 inline-flex items-center gap-1 rounded bg-accent-mykt px-1.5 py-0.5 text-[10px] font-semibold text-accent-lenke" title={`Hentet fra Statens vegvesen ${fmtTid(k.tidspunkt)}`}>
        SVV <span className="font-normal">{fmtTid(k.tidspunkt)}</span>
      </span>
    ) : (
      <span className="ml-2 rounded bg-kant px-1.5 py-0.5 text-[10px] font-medium text-dempet" title={`Overstyrt manuelt ${fmtTid(k.tidspunkt)}`}>
        Manuell
      </span>
    );
  };
  const skjul = (id: Seksjon) => (seksjon === id ? "space-y-4" : "hidden");
  const ryddig = (e: React.ChangeEvent<HTMLElement>) => {
    const n = (e.target as HTMLInputElement).name;
    if (n in kilder) merkManuell(n);
    ogsaaDirty();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && forsokLukk()}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="modal-tittel" className="flex max-h-[100dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-kant bg-flate shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-kant px-5 py-3.5">
          <h2 id="modal-tittel" className="text-lg font-semibold">
            Rediger bil
          </h2>
          <button type="button" onClick={forsokLukk} aria-label="Lukk" className="flex h-10 w-10 items-center justify-center rounded-lg text-xl text-dempet hover:bg-kant/60 hover:text-tekst">
            ×
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav aria-label="Seksjoner" className="flex shrink-0 gap-1 overflow-x-auto border-b border-kant p-2 sm:w-48 sm:flex-col sm:overflow-visible sm:border-r sm:border-b-0 sm:p-3">
            {SEKSJONER.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setSeksjon(x.id)}
                aria-current={seksjon === x.id ? "true" : undefined}
                className={`min-h-10 shrink-0 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap ${seksjon === x.id ? "bg-accent-mykt font-medium text-tekst" : "text-dempet hover:bg-kant/60 hover:text-tekst"}`}
              >
                {x.tittel}
                {feilSeksjoner.includes(x.id) && (
                  <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-feil">
                    <span aria-hidden className="h-2 w-2 rounded-full bg-feil" />
                    <span>Mangler</span>
                    <span className="sr-only"> eller har feil i {x.tittel}</span>
                  </span>
                )}
              </button>
            ))}
          </nav>

          <form
            ref={skjema}
            id="bil-modal-form"
            className="min-h-0 flex-1 overflow-y-auto p-5"
            noValidate
            onChange={ryddig}
            onInput={(e) => {
              ogsaaDirty();
              // Fjern markeringen så snart feltene i fanen er gyldige
              if (feilSeksjoner.length) {
                const u = ugyldigePerSeksjon(e.currentTarget);
                setFeilSeksjoner((f) => f.filter((x) => u.has(x)));
              }
            }}
            onSubmit={(e) => {
              e.preventDefault();
              const u = ugyldigePerSeksjon(e.currentTarget);
              if (u.size > 0) {
                const rekkefolge = SEKSJONER.map((x) => x.id).filter((x) => u.has(x));
                setFeilSeksjoner(rekkefolge);
                setSeksjon(rekkefolge[0]!);
                const forste = u.get(rekkefolge[0]!)![0]!;
                // Feltet er skjult til fanen er vist; vent på neste tegning før vi fokuserer og viser meldingen
                requestAnimationFrame(() => (forste as HTMLInputElement).reportValidity());
                return;
              }
              setFeilSeksjoner([]);
              const fd = new FormData(e.currentTarget);
              startTransition(() => lagreAction(fd));
            }}
          >
            <input type="hidden" name="id" value={bil.id} />
            <input type="hidden" name="felt_kilder" value={JSON.stringify(kilder)} />

            {/* Grunndata */}
            <section data-seksjon="grunndata" className={skjul("grunndata")} aria-label="Grunndata">
              <div>
                <label className="label" htmlFor="regnr">
                  Registreringsnummer
                </label>
                <div className="flex gap-2">
                  <input id="regnr" name="regnr" defaultValue={bil.regnr} className="input font-mono uppercase" required />
                  <button type="button" className="btn shrink-0" onClick={hentSvv} disabled={!svvAktiv || svv.laster} title={svvAktiv ? undefined : "SVV-oppslag er ikke satt opp"}>
                    {svv.laster ? "Henter …" : "Hent fra Statens vegvesen"}
                  </button>
                </div>
                {svv.feil && <p role="alert" className="mt-2 text-sm text-feil">{svv.feil}</p>}
                {svv.ok && <p role="status" className="mt-2 text-sm text-ok">{svv.ok}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="merke">Merke{merke("merke")}</label>
                  <input id="merke" name="merke" defaultValue={bil.merke} className="input" required />
                </div>
                <div>
                  <label className="label" htmlFor="modell">Modell{merke("modell")}</label>
                  <input id="modell" name="modell" defaultValue={bil.modell} className="input" required />
                </div>
                <div>
                  <label className="label" htmlFor="aarsmodell">Årsmodell{merke("aarsmodell")}</label>
                  <input id="aarsmodell" name="aarsmodell" inputMode="numeric" defaultValue={bil.aarsmodell} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="drivstofftype">Drivstoff{merke("drivstofftype")}</label>
                  <input id="drivstofftype" name="drivstofftype" defaultValue={bil.drivstofftype} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="eu_frist">Neste EU-frist{merke("eu_frist")}</label>
                  <input id="eu_frist" name="eu_frist" type="date" defaultValue={bil.euFrist} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="kallenavn">Kallenavn <span className="font-normal text-dempet">(valgfritt)</span></label>
                  <input id="kallenavn" name="kallenavn" defaultValue={bil.kallenavn} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="vin">Understellsnr. (VIN) <span className="font-normal text-dempet">(valgfritt)</span></label>
                  <input id="vin" name="vin" defaultValue={bil.vin} maxLength={17} autoCapitalize="characters" className="input font-mono uppercase" />
                </div>
              </div>
              <p className="text-xs text-dempet">Felt fra Statens vegvesen merkes «SVV» med tidspunkt. Endrer du et slikt felt selv, merkes det «Manuell» og huskes.</p>
            </section>

            {/* Kjøp og salg */}
            <section data-seksjon="kjop" className={skjul("kjop")} aria-label="Kjøp og salg">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="kjopsdato">Kjøpsdato</label>
                  <input id="kjopsdato" name="kjopsdato" type="date" defaultValue={bil.kjopsdato} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="kjopspris">Kjøpspris (kr)</label>
                  <input id="kjopspris" name="kjopspris" inputMode="decimal" defaultValue={bil.kjopspris} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="start_km">Km ved kjøp</label>
                  <input id="start_km" name="start_km" inputMode="numeric" defaultValue={bil.startKm} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="selger">Kjøpt fra</label>
                  <input id="selger" name="selger" defaultValue={bil.selger} className="input" />
                </div>
              </div>
              <fieldset>
                <legend className="label">Status</legend>
                <div className="flex flex-wrap gap-2">
                  {(["aktiv", "solgt", "vraket"] as const).map((v) => (
                    <label key={v} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${status === v ? "border-accent bg-accent-mykt" : "border-kant-sterk"}`}>
                      <input type="radio" name="status" value={v} checked={status === v} onChange={() => setStatus(v)} />
                      {v === "aktiv" ? "Aktiv" : v === "solgt" ? "Solgt" : "Vraket"}
                    </label>
                  ))}
                </div>
              </fieldset>
              {status !== "aktiv" && (
                <div className="grid gap-4 rounded-xl border border-kant p-4 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="salgsdato">{status === "solgt" ? "Salgsdato" : "Dato for vraking"} *</label>
                    <input id="salgsdato" name="salgsdato" type="date" required defaultValue={bil.salgsdato} className="input" />
                  </div>
                  <div>
                    <label className="label" htmlFor="slutt_km">{status === "solgt" ? "Km ved salg" : "Km ved vraking"}</label>
                    <input id="slutt_km" name="slutt_km" inputMode="numeric" defaultValue={bil.sluttKm} className="input" />
                  </div>
                  <div>
                    <label className="label" htmlFor="salgspris">{status === "solgt" ? "Salgspris (kr) *" : "Vrakpant (kr, valgfritt)"}</label>
                    <input id="salgspris" name="salgspris" inputMode="decimal" required={status === "solgt"} defaultValue={bil.salgspris} className="input" />
                  </div>
                </div>
              )}
            </section>

            {/* Forsikring */}
            <section data-seksjon="forsikring" className={skjul("forsikring")} aria-label="Forsikring">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="selskap">Selskap</label>
                  <input id="selskap" name="selskap" defaultValue={bil.selskap} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="premie">Premie per år (kr)</label>
                  <input id="premie" name="premie" inputMode="decimal" defaultValue={bil.premie} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="km_grense_valg">Km-grense per år</label>
                  <select id="km_grense_valg" name="km_grense_valg" value={grenseValg} onChange={(e) => setGrenseValg(e.target.value)} className="input">
                    <option value="">Ikke oppgitt</option>
                    {KM_GRENSER.map((g) => (
                      <option key={g} value={g}>{g.toLocaleString("nb-NO")} km</option>
                    ))}
                    <option value="egen">Egendefinert …</option>
                  </select>
                  {grenseValg === "egen" && (
                    <input name="km_grense_egen" inputMode="numeric" aria-label="Egendefinert km-grense" placeholder="f.eks. 35000" value={egenGrense} onChange={(e) => setEgenGrense(e.target.value)} className="input mt-2" required />
                  )}
                </div>
                <div>
                  <label className="label" htmlFor="forsikring_start_km">Km ved start av avtalen</label>
                  <input id="forsikring_start_km" name="forsikring_start_km" inputMode="numeric" value={avtaleStartKm} onChange={(e) => setAvtaleStartKm(e.target.value)} className="input" />
                  <span className="hint">Km-stand da gjeldende avtaleperiode begynte.</span>
                </div>
                <div>
                  <span className="label">Siste km i avtaleperioden</span>
                  <div className="input flex items-center bg-kant/40 tabular-nums" aria-live="polite">
                    {(() => {
                      const g = grenseValg === "egen" ? Number(egenGrense) : Number(grenseValg);
                      const s = Number(avtaleStartKm);
                      return avtaleStartKm !== "" && g > 0 && Number.isFinite(s) ? `${(s + g).toLocaleString("nb-NO")} km` : <span className="text-dempet">start + km-grense</span>;
                    })()}
                  </div>
                  <span className="hint">Regnes ut: start-km pluss km-grensen.</span>
                </div>
                <div>
                  <label className="label" htmlFor="egenandel">Egenandel (kr)</label>
                  <input id="egenandel" name="egenandel" inputMode="decimal" defaultValue={bil.egenandel} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="fornyelse">Fornyelsesdato</label>
                  <input id="fornyelse" name="fornyelse" type="date" defaultValue={bil.fornyelse} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="betaling">Betalingsfrekvens</label>
                  <select id="betaling" name="betaling" defaultValue={bil.betaling} className="input">
                    <option value="">Ikke oppgitt</option>
                    <option value="maanedlig">Månedlig</option>
                    <option value="kvartalsvis">Kvartalsvis</option>
                    <option value="aarlig">Årlig</option>
                  </select>
                </div>
              </div>
              <label className="flex items-start gap-2.5 rounded-xl border border-kant p-3 text-sm">
                <input type="checkbox" name="fast_kostnad" value="1" defaultChecked={bil.harForsikringPost} className="mt-0.5 h-4 w-4" />
                <span>
                  <span className="font-medium">Legg premien inn som fast kostnad</span>
                  <span className="block text-dempet">Oppretter en gjentakende post fra neste fornyelse med betalingsfrekvensen over. Allerede registrerte oppføringer endres ikke.</span>
                </span>
              </label>
            </section>

            {/* Bilde og visning */}
            <section data-seksjon="visning" className={skjul("visning")} aria-label="Bilde og visning">
              <div>
                <span className="label">Bilde</span>
                <div className="flex flex-wrap items-center gap-4">
                  {bil.hovedbildeId ? (
                    <FokusBilde id={bil.hovedbildeId} x={fokus.x} y={fokus.y} onChange={(x, y) => { setFokus({ x, y }); ogsaaDirty(); }} />
                  ) : (
                    <div className="flex aspect-[4/3] w-64 items-center justify-center rounded-lg bg-kant text-sm text-dempet">Ingen bilde</div>
                  )}
                  <input type="hidden" name="fokus_x" value={fokus.x} />
                  <input type="hidden" name="fokus_y" value={fokus.y} />
                  <div className="space-y-1">
                    <label className="btn cursor-pointer">
                      {bildeStatus.laster ? "Laster opp …" : "Bytt bilde"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                        className="sr-only"
                        disabled={bildeStatus.laster}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void byttBilde(f);
                        }}
                      />
                    </label>
                    <p className="text-xs text-dempet">Bildet lastes opp med en gang (HEIC gjøres om til JPEG). Dra i bildet for å velge utsnitt – stående bilder vises uten at bilen kappes.</p>
                    {bildeStatus.feil && <p role="alert" className="text-sm text-feil">{bildeStatus.feil}</p>}
                    {bildeStatus.ok && <p role="status" className="text-sm text-ok">{bildeStatus.ok}</p>}
                  </div>
                </div>
              </div>
              <label className="flex items-start gap-2.5 text-sm">
                <input type="checkbox" name="er_aktiv" value="1" defaultChecked={bil.erAktivBil} disabled={status !== "aktiv"} className="mt-0.5 h-4 w-4" />
                <span>
                  <span className="font-medium">Aktiv bil</span>
                  <span className="block text-dempet">Bare én bil kan være aktiv. Velger du denne, mister den forrige statusen. {status !== "aktiv" && "Solgte og vrakede biler kan ikke være aktive."}</span>
                </span>
              </label>
              <fieldset>
                <legend className="label">Farge i grafer</legend>
                <div className="flex flex-wrap gap-2">
                  <input type="hidden" name="farge" value={farge} />
                  {BILFARGER.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={farge === f.id}
                      aria-label={f.id}
                      onClick={() => {
                        setFarge(f.id as BilfargeId);
                        queueMicrotask(ogsaaDirty);
                      }}
                      className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${farge === f.id ? "border-tekst" : "border-transparent"}`}
                      style={{ background: f.hex }}
                    >
                      {farge === f.id && <span aria-hidden className="text-sm font-bold text-black">✓</span>}
                    </button>
                  ))}
                </div>
              </fieldset>
            </section>

            {lagreState?.feil && <div className="mt-4"><Feilmelding>{lagreState.feil}</Feilmelding></div>}
            {lagreState?.ok && <p role="status" className="mt-4 text-sm text-ok">{lagreState.ok}</p>}
          </form>
        </div>

        <footer className="border-t border-kant px-5 py-3">
          {bekreftSlett ? (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                startTransition(() => slettAction(new FormData(e.currentTarget)));
              }}
            >
              <input type="hidden" name="id" value={bil.id} />
              <div className="min-w-48 flex-1">
                <label className="label" htmlFor="bekreft-regnr">
                  Slett {bil.regnr}? Skriv registreringsnummeret for å bekrefte.
                </label>
                <input id="bekreft-regnr" value={regnrBekreft} onChange={(e) => setRegnrBekreft(e.target.value)} className="input uppercase" autoComplete="off" />
                <p className="hint">Bilen skjules, men alt beholdes og kan gjenopprettes i 30 dager fra Admin.</p>
                {slettState?.feil && <Feilmelding>{slettState.feil}</Feilmelding>}
              </div>
              <button type="button" className="btn" onClick={() => setBekreftSlett(false)}>Avbryt</button>
              <button type="submit" disabled={sletter || regnrBekreft.trim().toUpperCase() !== bil.regnr.toUpperCase()} className="btn-danger">
                {sletter ? "Sletter …" : "Slett bil"}
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div>
                {bil.kanSlette && (
                  <button type="button" onClick={() => setBekreftSlett(true)} className="btn-danger">
                    Slett bil
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={forsokLukk} className="btn">Avbryt</button>
                <button type="submit" form="bil-modal-form" disabled={lagrer} className="btn-primary">
                  {lagrer ? "Lagrer …" : "Lagre endringer"}
                </button>
              </div>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
