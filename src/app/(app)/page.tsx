import Link from "next/link";
import { hentForside } from "@/lib/data-forside";
import { type BilOversikt } from "@/lib/data";
import { krevBruker } from "@/lib/auth";
import { iDag } from "@/lib/dato";
import { dato, km, kr, krPerKm, periode } from "@/lib/format";
import { KATEGORI_KORT } from "@/lib/format";
import { AktivMerke, Bilbilde, NokkeltallKort, Verdi } from "@/components/ui";
import { Handlingsliste } from "@/components/forside/Handlingsliste";

export const dynamic = "force-dynamic";

export default async function Garasjen() {
  const idag = iDag();
  const bruker = await krevBruker();
  const f = await hentForside(bruker, idag);

  if (f.park.length === 0) {
    return (
      <div className="card mx-auto max-w-md space-y-3 text-center">
        <h1 className="text-xl font-semibold">Garasjen er tom</h1>
        <p className="muted">Legg inn bilen din for å komme i gang.</p>
        <Link href="/biler/ny" className="btn-primary">
          + Legg til bil
        </Link>
      </div>
    );
  }
  const n = f.nokkeltall;
  const endring = n?.drift.endringProsent;
  const fasteSum = f.faste.reduce((a, x) => a + x.belop, 0);

  return (
    <div className="space-y-6">
      {f.naa && <Hero b={f.naa} />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Handlingsliste punkter={f.punkter} />

        <div className="space-y-6">
          <section className="card space-y-3" aria-labelledby="budsjett-tittel">
            <h2 id="budsjett-tittel" className="h2">
              Budsjett {idag.slice(0, 4)}
            </h2>
            {f.budsjettKort ? (
              <>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-lg font-semibold tabular-nums">{kr(f.budsjettKort.brukt)}</span>
                  <span className="text-dempet">av {kr(f.budsjettKort.budsjett)}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Budsjett brukt"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round(f.budsjettKort.andel * 100))}
                  className="h-2.5 overflow-hidden rounded-full bg-kant"
                >
                  <div
                    className={`h-full rounded-full ${f.budsjettKort.nivaa === "over" ? "bg-feil" : f.budsjettKort.nivaa === "naer" ? "bg-advarsel" : "bg-accent"}`}
                    style={{ width: `${Math.min(100, f.budsjettKort.andel * 100)}%` }}
                  />
                </div>
                <div className="text-xs text-dempet">{Math.round(f.budsjettKort.andel * 100)} % brukt</div>
              </>
            ) : (
              <p className="text-sm text-dempet">
                Ikke satt for {idag.slice(0, 4)}.{" "}
                {f.naa && (
                  <Link href={`/biler/${f.naa.bil.id}?fane=kostnader#budsjett`} className="lenke">
                    Sett budsjett
                  </Link>
                )}
              </p>
            )}
          </section>

          <section className="card space-y-3" aria-labelledby="faste-tittel">
            <div className="flex items-baseline justify-between">
              <h2 id="faste-tittel" className="h2">
                Faste kostnader neste 90 dager
              </h2>
              <Link href="/kostnader/faste" className="lenke text-sm">
                Administrer
              </Link>
            </div>
            {f.faste.length === 0 ? (
              <p className="text-sm text-dempet">Ingen faste kostnader i perioden.</p>
            ) : (
              <>
                <ul className="divide-y divide-kant text-sm">
                  {f.faste.slice(0, 6).map((x) => (
                    <li key={`${x.postId}-${x.dato}`} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0 truncate">
                        <span className="text-dempet tabular-nums">{dato(x.dato).slice(0, 5)}</span> {x.beskrivelse}
                      </span>
                      <span className="shrink-0 tabular-nums text-lopende">{kr(x.belop)}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-between border-t border-kant pt-2 text-sm font-medium">
                  <span>{f.faste.length} betalinger</span>
                  <span className="tabular-nums">{kr(fasteSum)}</span>
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {n && (
        <section aria-label="Nøkkeltall" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <NokkeltallKort
            label={`Drift ${idag.slice(0, 4)}`}
            hint={endring != null ? `${endring > 0 ? "+" : ""}${endring.toFixed(0)} % mot samme periode i fjor` : "ingen tall fra i fjor å sammenligne med"}
          >
            {kr(n.drift.iAar)}
          </NokkeltallKort>
          <NokkeltallKort label="Kr/km drift" hint={f.naa ? `${f.naa.bil.kallenavn ?? f.naa.bil.modell}` : undefined}>
            <Verdi tom={n.orePerKmDrift == null}>{krPerKm(n.orePerKmDrift)}</Verdi>
          </NokkeltallKort>
          <NokkeltallKort label="Bompenger per måned" hint="snitt siste 12 mnd">
            <Verdi tom={n.bomSnitt == null}>{n.bomSnitt == null ? "ikke beregnet" : kr(n.bomSnitt)}</Verdi>
          </NokkeltallKort>
          <NokkeltallKort label={`${KATEGORI_KORT.lading} ${idag.slice(0, 4)}`} hint={n.lading.orePerKwh != null ? `${(n.lading.orePerKwh / 100).toFixed(2).replace(".", ",")} kr/kWh snitt` : undefined}>
            {n.lading.antall === 0 ? <span className="muted">–</span> : kr(n.lading.belop)}
          </NokkeltallKort>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="h2">Bilparken</h2>
          <Link href="/biler/ny" className="btn">
            + Ny bil
          </Link>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {f.park.map((b) => (
            <li key={b.bil.id}>
              <BilKort b={b} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Toppbanner for bilen du kjører nå: stort bilde, navn og regnr, og de to tingene man oftest gjør. */
function Hero({ b }: { b: BilOversikt }) {
  const eu = b.forfall.find((x) => x.paaminnelse == null) ?? b.forfall[0];
  const dager = eu?.forfall.gjenstaarDager;
  return (
    <section aria-label={`${b.bil.merke} ${b.bil.modell}`} className="relative isolate overflow-hidden rounded-2xl bg-kant">
      <Bilbilde
        attachmentId={b.bil.hovedbildeId}
        fokus={{ x: b.bil.hovedbildeFokusX, y: b.bil.hovedbildeFokusY }}
        alt=""
        className="absolute inset-0 -z-10 h-full w-full"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
      <div className="flex min-h-56 flex-col justify-end gap-4 p-5 text-white sm:min-h-72 sm:p-7">
        <div>
          <div className="text-xs font-medium tracking-wider uppercase opacity-80">Garasjen</div>
          <h1 className="text-3xl font-bold sm:text-4xl">{b.bil.kallenavn ?? `${b.bil.merke} ${b.bil.modell}`}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm opacity-90">
            <span className="rounded bg-white/15 px-2 py-0.5 font-mono tracking-wider backdrop-blur">{b.bil.regnr}</span>
            {b.bil.kallenavn && <span>{b.bil.merke} {b.bil.modell}</span>}
            <span>{km(b.okonomi.naaKm)}</span>
            {dager != null && <span>{dager < 0 ? `▲ EU-kontroll forfalt for ${-dager} dager siden` : `EU-kontroll om ${dager} dager`}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/oppforing/ny?bil=${b.bil.id}`} className="btn-primary">+ Ny utgift</Link>
          <Link href={`/biler/${b.bil.id}?fane=km`} className="btn border-white/30 bg-white/15 text-white backdrop-blur hover:bg-white/25">Registrer km</Link>
          <Link href={`/biler/${b.bil.id}`} className="btn border-white/30 bg-white/15 text-white backdrop-blur hover:bg-white/25">Åpne bilen</Link>
        </div>
      </div>
    </section>
  );
}

function BilKort({ b }: { b: BilOversikt }) {
  const aktiv = !b.bil.salgsdato;
  return (
    <Link
      href={`/biler/${b.bil.id}`}
      className={`card block h-full overflow-hidden p-0 hover:shadow-md ${aktiv ? "ring-2 ring-accent/40" : ""}`}
    >
      <Bilbilde attachmentId={b.bil.hovedbildeId} fokus={{ x: b.bil.hovedbildeFokusX, y: b.bil.hovedbildeFokusY }} alt={`${b.bil.merke} ${b.bil.modell}`} className="aspect-[16/9] w-full" />
      <div className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-semibold">
              {b.bil.merke} {b.bil.modell}
            </div>
            <div className="text-xs muted">
              <span className="font-mono">{b.bil.regnr}</span>
              {b.bil.aarsmodell && ` · ${b.bil.aarsmodell}`}
            </div>
          </div>
          {aktiv ? (
            <AktivMerke />
          ) : (
            b.bil.avslutning === "vraket" && <span className="rounded-full bg-kant px-2 py-0.5 text-xs">Vraket</span>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <dt className="muted">Eierperiode</dt>
          <dd className="text-right">{periode(b.okonomi.eierperiodeMnd)}</dd>
          <dt className="muted">Periode</dt>
          <dd className="text-right text-xs leading-5">
            {b.bil.kjopsdato?.slice(0, 4) ?? "?"}–{b.bil.salgsdato ? b.bil.salgsdato.slice(0, 4) : "nå"}
          </dd>
          <dt className="muted">Kjørt</dt>
          <dd className="text-right tabular-nums">{km(b.okonomi.kjortKm)}</dd>
          <dt className="muted">Kjøpt for</dt>
          <dd className="text-right tabular-nums">{kr(b.bil.kjopspris)}</dd>
          <dt className="muted">{b.bil.avslutning === "vraket" ? "Vrakpant" : "Solgt for"}</dt>
          <dd className="text-right tabular-nums">{aktiv ? "–" : kr(b.bil.salgspris)}</dd>
        </dl>
      </div>
    </Link>
  );
}
