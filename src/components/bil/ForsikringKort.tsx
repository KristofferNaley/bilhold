import Link from "next/link";
import { Verdi } from "@/components/ui";
import { fornyelseFor, type AvtaleKm, type AvtaleMedKm } from "@/lib/calc/avtaler";
import { grenseAndel, kmSiste12Mnd, prognoseGrense } from "@/lib/calc/forsikring";
import { forsikringsgrense, type Avlesning, type KmEstimat } from "@/lib/calc/kmPerAar";
import { vurderGrense } from "@/lib/calc/kmPerMaaned";
import { dato, km, kr } from "@/lib/format";
import type { Attachment, Forsikringsavtale } from "@/db/schema";
import { Ikon } from "@/components/Ikon";

const BETALING = { maanedlig: "Månedlig", kvartalsvis: "Kvartalsvis", aarlig: "Årlig" } as const;
type Avtale = AvtaleMedKm<Forsikringsavtale>;

const kmTekst = (v: AvtaleKm | null) => (v ? `${v.anslag ? "ca. " : ""}${km(v.km)}` : "ukjent km");
const PER = { maanedlig: "måned", kvartalsvis: "kvartal", aarlig: "år" } as const;
const periode = (a: Forsikringsavtale) => `${a.fraDato ? dato(a.fraDato) : "Ukjent start"} – ${a.tilDato ? dato(a.tilDato) : "løpende"}`;

/** Forsikringskortet på «Forsikring»-fanen: bruk mot km-grensen i gjeldende avtale, og historikken over alle avtaler. */
export function ForsikringKort({ bilId, avtaler, vedlegg, avlesninger, idag, kanRedigere }: { bilId: number; avtaler: Avtale[]; vedlegg: Attachment[]; avlesninger: Avlesning[]; idag: string; kanRedigere: boolean }) {
  const naa = avtaler.find((a) => a.status === "gjeldende");
  const kommende = avtaler.filter((a) => a.status === "kommende").reverse();
  const tidligere = avtaler.filter((a) => a.status === "avsluttet");
  return (
    <section className="card space-y-4" aria-labelledby="forsikring-tittel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="forsikring-tittel" className="h2">
          Forsikring
        </h2>
        {kanRedigere && (
          <div className="flex flex-wrap gap-2">
            {naa && (
              <Link href={`/biler/${bilId}?fane=forsikring&avtale=${naa.avtale.id}`} scroll={false} className="btn">
                Rediger
              </Link>
            )}
            <Link href={`/biler/${bilId}?fane=forsikring&avtale=ny`} scroll={false} className="btn">
              {avtaler.length ? "Ny avtale" : "Legg inn"}
            </Link>
          </div>
        )}
      </div>
      {!naa && <p className="text-sm text-dempet">{avtaler.length ? "Ingen avtale gjelder i dag." : "Ingen forsikring er lagt inn ennå."}</p>}
      {naa && <Gjeldende a={naa} vedlegg={vedlegg} avlesninger={avlesninger} idag={idag} />}
      <Liste tittel={kommende.length > 1 ? "Kommende avtaler" : "Kommende avtale"} avtaler={kommende} vedlegg={vedlegg} bilId={bilId} kanRedigere={kanRedigere} />
      <Liste tittel="Tidligere avtaler" avtaler={tidligere} vedlegg={vedlegg} bilId={bilId} kanRedigere={kanRedigere} />
    </section>
  );
}

function Liste({ tittel, avtaler, vedlegg, bilId, kanRedigere }: { tittel: string; avtaler: Avtale[]; vedlegg: Attachment[]; bilId: number; kanRedigere: boolean }) {
  if (avtaler.length === 0) return null;
  return (
    <div className="border-t border-kant pt-4">
      <h3 className="text-sm font-semibold">{tittel}</h3>
      <ul className="divide-y divide-kant">
        {avtaler.map(({ avtale: a, status, start, slutt, kjort }) => (
          <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium">{a.selskap ?? <span className="muted italic">selskap ikke oppgitt</span>}</div>
              <div className="text-dempet tabular-nums">{periode(a)}</div>
              {(status === "avsluttet" || start) && (
                <div className="text-dempet tabular-nums">
                  {status === "avsluttet" ? `${kmTekst(start)} – ${kmTekst(slutt)}` : `Starter på ${kmTekst(start)}`}
                </div>
              )}
              <Vedleggslenker avtaleId={a.id} vedlegg={vedlegg} />
            </div>
            <div className="text-right tabular-nums">
              {kjort != null && <div className="font-medium">{km(kjort)} kjørt</div>}
              {a.premie != null && <div className="text-dempet">{kr(a.premie)} per år</div>}
              {kanRedigere && (
                <Link href={`/biler/${bilId}?fane=forsikring&avtale=${a.id}`} scroll={false} className="lenke" aria-label={`Rediger avtalen med ${a.selskap ?? "ukjent selskap"}`}>
                  Rediger
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Polisen og andre filer på avtalen. Åpnes i ny fane. */
function Vedleggslenker({ avtaleId, vedlegg }: { avtaleId: number; vedlegg: Attachment[] }) {
  const egne = vedlegg.filter((v) => v.forsikringsavtaleId === avtaleId);
  if (egne.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm" aria-label="Vedlegg">
      {egne.map((v) => (
        <li key={v.id} className="max-w-full">
          <a href={`/api/filer/${v.id}`} target="_blank" rel="noopener" className="lenke flex items-center gap-1.5">
            <Ikon navn="vedlegg" storrelse={14} />
            <span className="truncate">{v.tittel ?? v.originalnavn}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Hvor mye av km-grensen som er brukt, og når den nås. Vises likt på «Forsikring» og «Kjørelengde». */
export function Grensebruk({ a: { avtale, start }, avlesninger, idag }: { a: Avtale; avlesninger: Avlesning[]; idag: string }) {
  const grense = avtale.kmGrense;
  const fornyelse = fornyelseFor(avtale);
  const prog = grense && fornyelse ? prognoseGrense({ avlesninger, grense, fornyelse, idag, startKm: start?.km, fra: avtale.fraDato, til: avtale.tilDato }) : null;
  // Når avtalens start er kjent, regnes bruken derfra; ellers siste 12 måneder
  const fraStart = prog != null && (start != null || avtale.fraDato != null);
  const k12 = fraStart ? { km: prog.kmHittil } : kmSiste12Mnd(avlesninger);
  const andel = k12 ? grenseAndel(k12.km, grense) : null;
  const prosent = andel == null ? 0 : Math.min(100, andel * 100);
  const farge = andel == null ? "bg-accent" : andel >= 1 ? "bg-feil" : andel >= 0.9 ? "bg-advarsel" : "bg-accent";
  const sluttTekst = prog && `${prog.slutt === prog.fornyelse ? "fornyelsen" : "avtaleslutt"} ${dato(prog.slutt)}`;
  const manglerStart = !!avtale.fraDato && !start;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="text-dempet">Km-grense per år</span>
        <span className="font-medium tabular-nums">{grense ? km(grense) : <span className="muted italic">ikke oppgitt</span>}</span>
      </div>
      {grense ? (
        <>
          <div
            role="progressbar"
            aria-label={`Brukt av km-grensen ${fraStart ? "i avtaleperioden" : "siste 12 måneder"}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={k12 ? Math.round(prosent) : undefined}
            className="h-3 overflow-hidden rounded-full bg-kant"
          >
            <div className={`h-full rounded-full ${farge}`} style={{ width: `${prosent}%` }} />
          </div>
          <p className="text-sm">
            {k12 ? (
              <>
                <span className="font-medium tabular-nums">{km(k12.km)}</span> av {km(grense)} {fraStart ? "i avtaleperioden" : "siste 12 mnd"} ({Math.round((andel ?? 0) * 100)} %)
              </>
            ) : (
              <span className="text-dempet">Trenger km ved start av avtalen, eller avlesninger som dekker 12 måneder, for å regne ut brukt andel.</span>
            )}
          </p>
        </>
      ) : null}
      {prog?.startKm != null && (
        <p className="text-sm text-dempet">
          Perioden startet {dato(prog.aarStart)} på <span className="tabular-nums text-tekst">{km(prog.startKm)}</span> · siste km i perioden:{" "}
          <span className="font-medium tabular-nums text-tekst">{km(prog.startKm + grense!)}</span>
        </p>
      )}
      {manglerStart && <p className="text-sm text-dempet">Km ved start av avtalen er ikke kjent ennå. Registrer km-stand, så regnes den ut.</p>}
      {grense && !fornyelse && <p className="text-sm text-dempet">Legg inn fornyelsesdato for å få prognose.</p>}
      {prog && (
        <p className={`rounded-lg px-3 py-2 text-sm ${prog.naasFoerFornyelse ? "bg-advarsel-flate text-advarsel" : "bg-kant/50 text-dempet"}`}>
          {prog.alleredeNadd
            ? `Grensen er nådd i inneværende forsikringsår (${km(prog.kmHittil)} siden ${dato(prog.aarStart)}).`
            : prog.naasFoerFornyelse
              ? `Grensen nås omtrent ${dato(prog.grenseNaas!)}, før ${sluttTekst}. Forventet ${km(prog.forventetVedFornyelse)} da.`
              : `Forventet ${km(prog.forventetVedFornyelse)} ved ${sluttTekst}. Grensen nås ikke før da.`}
          {prog.delvis && " (Beregnet fra første avlesning, ikke hele forsikringsåret.)"}
        </p>
      )}
    </div>
  );
}

function Gjeldende({ a, vedlegg, avlesninger, idag }: { a: Avtale; vedlegg: Attachment[]; avlesninger: Avlesning[]; idag: string }) {
  const { avtale, start } = a;
  return (
    <>
      <Grensebruk a={a} avlesninger={avlesninger} idag={idag} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-dempet">Selskap</dt>
          <dd>{avtale.selskap ?? <span className="muted italic">ikke oppgitt</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Avtaleperiode</dt>
          <dd className="tabular-nums">{periode(avtale)}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Km ved start</dt>
          <dd className="tabular-nums">{start ? kmTekst(start) : <span className="muted italic">ikke kjent</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Premie per år</dt>
          <dd className="tabular-nums">{avtale.premie != null ? <Verdi>{kr(avtale.premie)}</Verdi> : <span className="muted italic">ikke oppgitt</span>}{avtale.betaling && <span className="block text-xs text-dempet">{BETALING[avtale.betaling]} betaling</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Trafikkforsikringsavgift</dt>
          <dd className="tabular-nums">
            {avtale.tfaBelop && avtale.tfaFrekvens ? `${kr(avtale.tfaBelop)} per ${PER[avtale.tfaFrekvens]}` : <span className="muted italic">ikke oppgitt</span>}
            {!!avtale.tfaBelop && <span className="block text-xs text-dempet">{avtale.tfaIPremien ? "Med i premien" : "I tillegg til premien"}</span>}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Fornyelse</dt>
          <dd>{avtale.fornyelse ? dato(avtale.fornyelse) : <span className="muted italic">ikke oppgitt</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Egenandel</dt>
          <dd className="tabular-nums">{avtale.egenandel != null ? kr(avtale.egenandel) : <span className="muted italic">ikke oppgitt</span>}</dd>
        </div>
      </dl>
      <Vedleggslenker avtaleId={avtale.id} vedlegg={vedlegg} />
    </>
  );
}

/** Passer km-grensen til det som faktisk kjøres? Km per år er koblingen mellom kjørelengden og forsikringen. */
export function GrenseRaad({ bilId, estimat, grense }: { bilId: number; estimat: KmEstimat; grense: number | null }) {
  const v = grense ? vurderGrense(estimat, grense) : null;
  const f = forsikringsgrense(estimat.kmPerAar);
  const forslag = f.naerGrensen ? f.nesteGrense : f.grense;
  return (
    <section className="card space-y-2" aria-labelledby="grense-raad">
      <h2 id="grense-raad" className="h2">Passer km-grensen?</h2>
      <p className="text-sm">
        Du kjører omtrent <span className="font-medium tabular-nums">{km(estimat.kmPerAar)}</span> i året
        {estimat.grunnlag === "siste_12_mnd" ? ", målt over de siste 12 månedene." : `. Avlesningene dekker ${estimat.dager} dager, så sesongen kan gi utslag.`}
      </p>
      <p className="text-sm">
        {v == null
          ? forslag != null
            ? `${km(forslag)} er minste vanlige grense som dekker det${f.naerGrensen ? " med litt margin" : ""}.`
            : "Det er over de vanlige grensene. Sjekk med selskapet."
          : v.type === "for_lav"
            ? `Avtalen dekker ${km(grense)}, som er for lite. ${v.forslag != null ? `Minste vanlige grense som dekker det er ${km(v.forslag)}.` : "Sjekk med selskapet hva de tilbyr."}`
            : v.type === "kan_senkes"
              ? `Avtalen dekker ${km(grense)}. ${km(v.forslag)} ville også holdt, og kan gi lavere premie.`
              : `Avtalen dekker ${km(grense)}, og det passer.`}
      </p>
      <Link href={`/biler/${bilId}?fane=km`} scroll={false} className="lenke text-sm">Se km per måned</Link>
    </section>
  );
}
