import Link from "next/link";
import { Verdi } from "@/components/ui";
import { grenseAndel, kmSiste12Mnd, prognoseGrense } from "@/lib/calc/forsikring";
import type { Avlesning } from "@/lib/calc/kmPerAar";
import { dato, km, kr } from "@/lib/format";
import type { Vehicle } from "@/db/schema";

const BETALING = { maanedlig: "Månedlig", kvartalsvis: "Kvartalsvis", aarlig: "Årlig" } as const;

/** Forsikringskortet på «Km og forsikring»: km-grense, brukt andel siste 12 mnd, prognose og avtalen. */
export function ForsikringKort({ bil, avlesninger, idag, kanRedigere }: { bil: Vehicle; avlesninger: Avlesning[]; idag: string; kanRedigere: boolean }) {
  const grense = bil.forsikringKmGrense;
  const startKm = bil.forsikringStartKm;
  const prog = grense && bil.forsikringFornyelse ? prognoseGrense({ avlesninger, grense, fornyelse: bil.forsikringFornyelse, idag, startKm }) : null;
  // Med oppgitt start-km regnes bruken fra avtalestart; ellers siste 12 måneder
  const fraStart = startKm != null && prog != null;
  const k12 = fraStart ? { km: prog.kmHittil } : kmSiste12Mnd(avlesninger);
  const andel = k12 ? grenseAndel(k12.km, grense) : null;
  const sluttKm = startKm != null && grense ? startKm + grense : null;
  const prosent = andel == null ? 0 : Math.min(100, andel * 100);
  const farge = andel == null ? "bg-accent" : andel >= 1 ? "bg-feil" : andel >= 0.9 ? "bg-advarsel" : "bg-accent";
  const harNoe = grense || bil.forsikringsselskap || bil.forsikringspremie || bil.forsikringFornyelse || bil.forsikringEgenandel;
  return (
    <section className="card space-y-4" aria-labelledby="forsikring-tittel">
      <div className="flex items-center justify-between gap-2">
        <h2 id="forsikring-tittel" className="h2">
          Forsikring
        </h2>
        {kanRedigere && (
          <Link href={`/biler/${bil.id}?fane=km&rediger=forsikring`} className="btn">
            {harNoe ? "Rediger" : "Legg inn"}
          </Link>
        )}
      </div>
      {!harNoe && <p className="text-sm text-dempet">Ingen forsikring er lagt inn ennå.</p>}

      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="text-dempet">Km-grense per år</span>
          <span className="font-medium tabular-nums">{grense ? km(grense) : <span className="muted italic">ikke oppgitt</span>}</span>
        </div>
        {grense ? (
          <>
            <div
              role="progressbar"
              aria-label="Brukt av km-grensen siste 12 måneder"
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
                <span className="text-dempet">Trenger avlesninger som dekker 12 måneder for å regne ut brukt andel.</span>
              )}
            </p>
          </>
        ) : null}
        {startKm != null && (
          <p className="text-sm text-dempet">
            Avtalen startet på <span className="tabular-nums text-tekst">{km(startKm)}</span>
            {sluttKm != null && <> · siste km i perioden: <span className="font-medium tabular-nums text-tekst">{km(sluttKm)}</span></>}
          </p>
        )}
        {grense && !bil.forsikringFornyelse && <p className="text-sm text-dempet">Legg inn fornyelsesdato for å få prognose.</p>}
        {prog && (
          <p className={`rounded-lg px-3 py-2 text-sm ${prog.naasFoerFornyelse ? "bg-advarsel-flate text-advarsel" : "bg-kant/50 text-dempet"}`}>
            {prog.alleredeNadd
              ? `Grensen er nådd i inneværende forsikringsår (${km(prog.kmHittil)} siden ${dato(prog.aarStart)}).`
              : prog.naasFoerFornyelse
                ? `Grensen nås omtrent ${dato(prog.grenseNaas!)}, før fornyelsen ${dato(prog.fornyelse)}. Forventet ${km(prog.forventetVedFornyelse)} ved fornyelse.`
                : `Forventet ${km(prog.forventetVedFornyelse)} ved fornyelsen ${dato(prog.fornyelse)}. Grensen nås ikke før da.`}
            {prog.delvis && " (Beregnet fra første avlesning, ikke hele forsikringsåret.)"}
          </p>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-dempet">Selskap</dt>
          <dd>{bil.forsikringsselskap ?? <span className="muted italic">ikke oppgitt</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Premie per år</dt>
          <dd className="tabular-nums">{bil.forsikringspremie != null ? <Verdi>{kr(bil.forsikringspremie)}</Verdi> : <span className="muted italic">ikke oppgitt</span>}{bil.forsikringBetaling && <span className="block text-xs text-dempet">{BETALING[bil.forsikringBetaling]} betaling</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Fornyelse</dt>
          <dd>{bil.forsikringFornyelse ? dato(bil.forsikringFornyelse) : <span className="muted italic">ikke oppgitt</span>}</dd>
        </div>
        <div>
          <dt className="text-xs text-dempet">Egenandel</dt>
          <dd className="tabular-nums">{bil.forsikringEgenandel != null ? kr(bil.forsikringEgenandel) : <span className="muted italic">ikke oppgitt</span>}</dd>
        </div>
      </dl>
    </section>
  );
}
