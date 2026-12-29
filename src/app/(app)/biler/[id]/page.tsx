import { harSvvNokkel } from "@/lib/svv/nokkel";
import Link from "next/link";
import { Fragment } from "react";
import { DokumentGalleri, } from "@/components/DokumentGalleri";
import { sorterDokumenter, tilDokumentRad } from "@/lib/dokumentrad";
import { nyligSlettet } from "@/lib/tjenester";
import { gjenopprettAction } from "../../oppforing/actions";
import type { DatoPresisjon } from "@/lib/kategorier";
import { notFound } from "next/navigation";
import { hentBil, tidligereVerksteder } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { KATEGORIER, KATEGORI_GRUPPE, type Kategori } from "@/lib/kategorier";
import { KATEGORI_KORT, KATEGORI_NAVN, dato, datoMedPresisjon, km, kr, krPerKm, periode, paaminnelseNavn } from "@/lib/format";
import { kostnadIAar, sumBelop } from "@/lib/calc";
import { forsikringsgrense } from "@/lib/calc/kmPerAar";
import { belopPerMaaned, belopSiden, etAarTilbake, kostnadPerGruppe } from "@/lib/calc/kostnadsgrupper";
import { Ikon, KategoriIkon } from "@/components/Ikon";
import { AktivMerke, Bilbilde, EstimatMerke, Nokkeltall, NokkeltallKort, Verdi } from "@/components/ui";
import { BekreftKnapp } from "@/components/knapper";
import { HvaKosterBilen } from "@/components/bil/HvaKosterBilen";
import { MaanedsStolper } from "@/components/bil/MaanedsStolper";
import { SisteHendelser } from "@/components/bil/SisteHendelser";
import { HovedbildeVelger } from "@/components/HovedbildeVelger";
import { krevBruker } from "@/lib/auth";
import { poster as hentPoster } from "@/lib/okonomi-tjenester";
import { oreTilInput } from "@/lib/skjema";
import { BilFaner, lesBilFane } from "@/components/bil/Faner";
import { ForsikringKort, GrenseRaad, Grensebruk } from "@/components/bil/ForsikringKort";
import { KmMaaneder } from "@/components/bil/KmMaaneder";
import { KmTabell } from "@/components/bil/KmTabell";
import { KostnaderFane, lesKostnadFilter } from "@/components/bil/KostnaderFane";
import { RedigerModal, type Seksjon } from "./RedigerModal";
import { AvtaleModal, type AvtaleSkjemaData } from "./AvtaleModal";
import { SalgModal } from "./SalgModal";
import { angreAvslutning } from "./modal-actions";
import { kanSkrive } from "@/lib/roller";
import { Kjorelengde } from "@/components/Kjorelengde";
import { ForfallLinje, dagerTekst } from "@/components/Paaminnelser";
import { VedleggListe } from "@/components/Vedlegg";
import { avtalerMedKm, type AvtaleMedKm } from "@/lib/calc/avtaler";
import type { Forsikringsavtale } from "@/db/schema";
import { kmSiste12Mnd } from "@/lib/calc/forsikring";
import { GalleriOpplasting, KmSkjema, PaaminnelseSkjema, VerdivurderingSkjema } from "./Skjemaer";
import { settPaaminnelseAktiv, slettKmAvlesning, slettPaaminnelse, slettVerdivurdering } from "./actions";

function avtaleSkjema({ avtale: a, start, slutt }: AvtaleMedKm<Forsikringsavtale>, fastKostnad: boolean): AvtaleSkjemaData {
  return {
    id: a.id,
    selskap: a.selskap ?? "",
    fra: a.fraDato ?? "",
    til: a.tilDato ?? "",
    startKm: a.startKm != null ? String(a.startKm) : "",
    sluttKm: a.sluttKm != null ? String(a.sluttKm) : "",
    utledetStartKm: a.startKm == null && start ? start.km : null,
    utledetSluttKm: a.sluttKm == null && slutt ? slutt.km : null,
    premie: oreTilInput(a.premie),
    kmGrense: a.kmGrense,
    egenandel: oreTilInput(a.egenandel),
    fornyelse: a.fornyelse ?? "",
    betaling: a.betaling ?? "",
    tfaBelop: oreTilInput(a.tfaBelop),
    tfaFrekvens: a.tfaFrekvens ?? "",
    tfaIPremien: a.tfaIPremien,
    fastKostnad,
  };
}

export async function generateMetadata({ params }: PageProps<"/biler/[id]">) {
  const bruker = await krevBruker();
  const d = await hentBil(Number((await params).id), bruker.id);
  return { title: d ? `${d.bil.merke} ${d.bil.modell} – Bilhold` : "Bilhold" };
}

export default async function BilSide({ params, searchParams }: PageProps<"/biler/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const idag = iDag();
  const bruker = await krevBruker();
  const d = await hentBil(id, bruker.id, idag);
  if (!d) notFound();
  const { bil, okonomi: o } = d;
  const skriv = kanSkrive(d.rolle);
  const aktiv = !bil.salgsdato;

  const sp = await searchParams;
  const fane = lesBilFane(sp.fane);
  const kostnadFilter = lesKostnadFilter(sp.filter);
  const redigerSeksjon = (["grunndata", "kjop", "visning"] as const).find((x) => x === sp.rediger) as Seksjon | undefined;
  const vistRedigering = skriv && redigerSeksjon ? (sp.vrak === "1" ? ("kjop" as Seksjon) : redigerSeksjon) : null;
  const postListe = await hentPoster(bruker.id, bil.id);
  const leverandorer = fane === "dokumenter" ? await tidligereVerksteder(bruker.id) : [];
  const kmAvl = d.kmPunkter;
  const avtaler = avtalerMedKm(d.avtaler, kmAvl, idag);
  // ?rediger=forsikring åpner gjeldende avtale (eller en ny hvis ingen gjelder), ?avtale=ny|id en bestemt
  const gjeldende = avtaler.find((a) => a.status === "gjeldende");
  const valgtAvtale = sp.avtale === "ny" ? null : sp.rediger === "forsikring" ? (gjeldende ?? null) : avtaler.find((a) => String(a.avtale.id) === sp.avtale);
  const k12 = kmSiste12Mnd(kmAvl);
  const faneHref = (f: string, ekstra = "") => `/biler/${bil.id}${f === "oversikt" ? "" : `?fane=${f}`}${ekstra ? `${f === "oversikt" ? "?" : "&"}${ekstra}` : ""}`;
  const vedleggPerEntry = new Map<number, number>();
  for (const a of d.vedlegg) if (a.entryId) vedleggPerEntry.set(a.entryId, (vedleggPerEntry.get(a.entryId) ?? 0) + 1);
  // Bilder av bilen: bilder uten oppføring og uten dokumenttype. Alt annet er dokumenter.
  const galleri = d.vedlegg.filter((a) => a.type === "bilde" && !a.entryId && !a.dokumenttype && !a.forsikringsavtaleId);
  const dokumenter = d.vedlegg.filter((a) => !galleri.includes(a));
  const inaktive = d.paaminnelser.filter((p) => !p.aktiv);
  const vraket = bil.avslutning === "vraket";
  const svvVraket = aktiv && bil.svvStatus?.toLowerCase() === "vraket";
  const aar = idag.slice(0, 4);
  const grupper = kostnadPerGruppe(d.entries);
  const sisteHendelser = d.entries.filter((e) => KATEGORI_GRUPPE[e.kategori] === "hendelse").slice(0, 5);
  // Bompenger og parkering regnes hver for seg, aldri sammen
  const sluttDato = bil.salgsdato ?? idag;
  const harBompenger = d.entries.some((e) => e.kategori === "bompenger");
  const bomMnd = belopPerMaaned(d.entries, "bompenger", sluttDato.slice(0, 7), 7);
  const harParkering = d.entries.some((e) => e.kategori === "parkering");
  const parkering12 = belopSiden(d.entries, "parkering", etAarTilbake(sluttDato));
  const est = d.kmEstimat;
  const km12 = est?.grunnlag === "siste_12_mnd" ? est.km : null;
  const grense = est ? forsikringsgrense(est.kmPerAar) : null;
  const eu = d.forfall.find((f) => f.type === "eu_kontroll");
  const manglerVerdi = aktiv && o.verditap == null && skriv;
  const slettede = skriv ? await nyligSlettet(bil.id) : [];
  const kontrakt = [
    ["Kjøpt fra", bil.selger],
    ["Solgt til", bil.kjoper],
    ["Bruktimportert", bil.bruktimportert == null ? null : bil.bruktimportert ? "Ja" : "Nei"],
    ["Serviceavtale", bil.serviceavtale],
    ["Tilbehør", bil.tilbehor],
    ["Tidligere skader", bil.tidligereSkader],
  ].filter((x): x is [string, string] => !!x[1]);

  const modalData = {
    id: bil.id,
    regnr: bil.regnr,
    merke: bil.merke,
    modell: bil.modell,
    aarsmodell: bil.aarsmodell ? String(bil.aarsmodell) : "",
    drivstofftype: bil.drivstofftype ?? "",
    kallenavn: bil.kallenavn ?? "",
    euFrist: bil.euFrist ?? "",
    feltKilder: bil.feltKilder,
    kjopsdato: bil.kjopsdato ?? "",
    kjopspris: oreTilInput(bil.kjopspris),
    omregistreringsavgift: oreTilInput(bil.omregistreringsavgift),
    omregistreringFortSomUtgift: bil.omregistreringFortSomUtgift,
    muligAvgiftFort: d.entries.some((e) => /omreg/i.test(`${e.notat ?? ""} ${e.verksted ?? ""}`)),
    startKm: bil.startKm != null ? String(bil.startKm) : "",
    selger: bil.selger ?? "",
    status: (vraket || sp.vrak === "1" ? "vraket" : bil.salgsdato ? "solgt" : "aktiv") as "aktiv" | "solgt" | "vraket",
    salgsdato: bil.salgsdato ?? (sp.vrak === "1" ? (bil.svvAvregistrert ?? "") : ""),
    salgspris: oreTilInput(bil.salgspris),
    sluttKm: bil.sluttKm != null ? String(bil.sluttKm) : "",
    erAktivBil: bil.erAktivBil,
    farge: bil.farge ?? "",
    hovedbildeId: bil.hovedbildeId,
    kanSlette: d.rolle === "eier",
    vin: bil.vin ?? "",
    fokusX: bil.hovedbildeFokusX,
    fokusY: bil.hovedbildeFokusY,
  };
  const redigerHref = `${faneHref(fane, "rediger=grunndata")}`;

  return (
    <div className="space-y-6">
      {/* Topp */}
      <section className="card flex flex-col gap-4 p-0 sm:flex-row sm:p-4">
        <Bilbilde attachmentId={bil.hovedbildeId} fokus={{ x: bil.hovedbildeFokusX, y: bil.hovedbildeFokusY }} alt={`${bil.merke} ${bil.modell}`} className="aspect-[4/3] w-full rounded-t-xl sm:w-60 sm:rounded-lg" />
        <div className="flex-1 space-y-3 px-4 pb-4 sm:p-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">
              {bil.kallenavn ? bil.kallenavn : `${bil.merke} ${bil.modell}`}
            </h1>
            {bil.erAktivBil && aktiv ? <AktivMerke /> : !aktiv && <span className="rounded-full bg-kant px-2 py-0.5 text-xs">{vraket ? "Vraket" : "Solgt"}</span>}
          </div>
          <div className="text-sm muted">
            {bil.kallenavn && <span>{bil.merke} {bil.modell} · </span>}
            <span className="font-mono tracking-wide">{bil.regnr}</span>
            {bil.aarsmodell && ` · ${bil.aarsmodell}`}
            {bil.drivstofftype && ` · ${bil.drivstofftype}`}
          </div>
          <div className="text-sm">
            <span className="muted">Km nå </span>
            <span className="font-semibold tabular-nums">{km(o.naaKm)}</span>
          </div>
          {svvVraket && (
            <div className="rounded-lg border border-advarsel/50 bg-advarsel-flate p-2 text-sm text-advarsel">
              Statens vegvesen oppgir at kjøretøyet er <strong>vraket</strong>
              {bil.svvAvregistrert && ` (${dato(bil.svvAvregistrert)})`}, men det står som aktivt her.{" "}
              {skriv && (
                <Link href={`/biler/${bil.id}?avslutt=vraket`} className="font-medium underline">
                  Registrer vraking
                </Link>
              )}
            </div>
          )}
          {skriv && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Link href={`/oppforing/ny?bil=${bil.id}`} className="btn-primary">
                + Ny utgift
              </Link>
              <Link href={`/biler/${bil.id}/historikk`} className="btn">
                Eksporter historikk
              </Link>
              <Link href={redigerHref} scroll={false} className="btn">
                Rediger bil
              </Link>
              {aktiv ? (
                <details className="relative">
                  <summary className="btn cursor-pointer list-none">Selg eller vrak ▾</summary>
                  <div className="absolute left-0 z-20 mt-1 flex min-w-40 flex-col rounded-xl border border-kant bg-flate p-1 shadow-lg">
                    <Link href={`/biler/${bil.id}?avslutt=solgt`} scroll={false} className="rounded-lg px-3 py-2 text-sm hover:bg-kant/60">Selg bil</Link>
                    <Link href={`/biler/${bil.id}?avslutt=vraket`} scroll={false} className="rounded-lg px-3 py-2 text-sm hover:bg-kant/60">Vrak bil</Link>
                  </div>
                </details>
              ) : (
                <form action={angreAvslutning}>
                  <input type="hidden" name="id" value={bil.id} />
                  <BekreftKnapp sporsmal={`Angre ${vraket ? "vrakingen" : "salget"}? Bilen blir aktiv igjen, og salgsopplysningene tømmes.`} className="btn">
                    Angre {vraket ? "vraking" : "salg"}
                  </BekreftKnapp>
                </form>
              )}
            </div>
          )}
        </div>
      </section>

      <BilFaner bilId={bil.id} aktiv={fane} />

      {fane === "oversikt" && (
        <div className="space-y-6">
          <section aria-label="Nøkkeltall" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <NokkeltallKort label="Kjørt i eierperioden" hint={o.kjortKmAnslag ? "bygger på anslått km" : undefined}>
              <Verdi tom={o.kjortKm == null}>{o.kjortKm == null ? "ikke beregnet" : `${o.kjortKmAnslag ? "≈ " : ""}${km(o.kjortKm)}`}</Verdi>
            </NokkeltallKort>
            <NokkeltallKort label="Drift totalt">{kr(o.driftskostnad)}</NokkeltallKort>
            <NokkeltallKort label="Kr/km drift">
              <Verdi>{krPerKm(o.orePerKmDrift)}</Verdi>
            </NokkeltallKort>
            <NokkeltallKort label={aktiv ? "Neste EU-kontroll" : vraket ? "Vraket" : "Solgt"} hint={aktiv && eu?.forfall.gjenstaarDager != null ? dagerTekst(eu.forfall.gjenstaarDager) : undefined}>
              {aktiv ? dato(eu?.forfall.nesteDato ?? bil.euFrist) : dato(bil.salgsdato)}
            </NokkeltallKort>
          </section>

          <HvaKosterBilen hendelse={grupper.hendelse} lopende={grupper.lopende} antall={d.entries.length} />

          <div className="grid gap-3.5 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <SisteHendelser entries={sisteHendelser} vedleggPerEntry={vedleggPerEntry} alleHref={faneHref("kostnader", "filter=hendelser")} />
            </div>
            {(harBompenger || harParkering) && (
              <div className="flex flex-col gap-3.5">
                {harBompenger && <MaanedsStolper tittel="Bompenger per måned" maaneder={bomMnd} delvisTil={aktiv ? idag : undefined} />}
                {harParkering && (
                  <section className="card space-y-1">
                    <h2 className="h2">Parkering</h2>
                    <div className="tall text-2xl tabular-nums">{kr(parkering12.belop)}</div>
                    <p className="text-[13px] muted">
                      Siste 12 mnd · {parkering12.antall} {parkering12.antall === 1 ? "oppføring" : "oppføringer"}
                    </p>
                  </section>
                )}
              </div>
            )}
          </div>

          <Kjorelengde estimat={d.kmEstimat} hele={d.kmEstimatHele} aktiv={aktiv} />

          {/* Økonomi */}
          <section className="card space-y-4">
            <div className="flex items-center gap-2">
              <h2 className="h2">Økonomi</h2>
              {o.erEstimat && <EstimatMerke />}
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
              <Nokkeltall label="Kjøpspris">{kr(bil.kjopspris)}</Nokkeltall>
              {bil.omregistreringsavgift != null && (
                <Nokkeltall label="Omreg.avgift" hint={bil.omregistreringFortSomUtgift ? "Med i driften" : undefined}>{kr(bil.omregistreringsavgift)}</Nokkeltall>
              )}
              <Nokkeltall label={aktiv ? "Verditap (est.)" : "Verditap"} hint={aktiv && o.verditap == null ? "Legg inn en verdivurdering" : undefined}>
                <Verdi>{kr(o.verditap)}</Verdi>
              </Nokkeltall>
              <Nokkeltall label="Drift">{kr(o.driftskostnad)}</Nokkeltall>
              <Nokkeltall label="Totalt">
                <Verdi>{kr(o.totalkostnad)}</Verdi>
              </Nokkeltall>
              <Nokkeltall label="Kr/km totalt">
                <Verdi>{krPerKm(o.orePerKmTotalt)}</Verdi>
              </Nokkeltall>
              <Nokkeltall label="Kr/km drift">
                <Verdi>{krPerKm(o.orePerKmDrift)}</Verdi>
              </Nokkeltall>
              <Nokkeltall label="Per måned totalt">
                <Verdi>{kr(o.orePerMndTotalt)}</Verdi>
              </Nokkeltall>
              <Nokkeltall label="Per måned drift">
                <Verdi>{kr(o.orePerMndDrift)}</Verdi>
              </Nokkeltall>
              {bil.salgsdato && <Nokkeltall label={vraket ? "Vrakpant" : "Salgspris"}>{kr(bil.salgspris)}</Nokkeltall>}
            </div>
          </section>

          {/* Påminnelser */}
          {aktiv && (
            <section id="paaminnelser" className="card scroll-mt-4 space-y-3">
              <h2 className="h2">Påminnelser</h2>
              {d.forfall.length === 0 && <p className="text-sm muted">Ingen påminnelser.</p>}
              <ul className="divide-y divide-kant">
                {d.forfall.map((f, i) => (
                  <li key={f.paaminnelse?.id ?? `eu-${i}`} className="space-y-1 py-2">
                    <ForfallLinje type={f.type} forfall={f.forfall} />
                    {f.paaminnelse ? (
                      <div className="flex gap-3 text-xs">
                        <form action={settPaaminnelseAktiv}>
                          <input type="hidden" name="vehicle_id" value={bil.id} />
                          <input type="hidden" name="id" value={f.paaminnelse.id} />
                          <input type="hidden" name="aktiv" value="0" />
                          <button className="muted hover:underline">Deaktiver</button>
                        </form>
                        <form action={slettPaaminnelse}>
                          <input type="hidden" name="vehicle_id" value={bil.id} />
                          <input type="hidden" name="id" value={f.paaminnelse.id} />
                          <BekreftKnapp sporsmal="Slette påminnelsen?" className="text-feil hover:underline">
                            Slett
                          </BekreftKnapp>
                        </form>
                      </div>
                    ) : (
                      <div className="text-xs muted">Fra Statens vegvesen</div>
                    )}
                  </li>
                ))}
              </ul>
              {inaktive.length > 0 && (
                <div className="text-sm">
                  <span className="muted">Deaktivert: </span>
                  {inaktive.map((p) => (
                    <form key={p.id} action={settPaaminnelseAktiv} className="mr-2 inline">
                      <input type="hidden" name="vehicle_id" value={bil.id} />
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="aktiv" value="1" />
                      <button className="lenke">{paaminnelseNavn(p.type)} (aktiver)</button>
                    </form>
                  ))}
                </div>
              )}
              {skriv && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium lenke">Ny påminnelse</summary>
                  <div className="pt-3">
                    <PaaminnelseSkjema vehicleId={bil.id} />
                  </div>
                </details>
              )}
            </section>
          )}

          {/* Verdivurderinger */}
          <section id="verdi" className="card scroll-mt-4 space-y-3">
            <h2 className="h2">Verdivurderinger</h2>
            {d.vurderinger.length === 0 ? (
              <p className="text-sm muted">{aktiv ? "Ingen ennå – verditap og totalkostnad vises som «ikke beregnet» til du legger inn en." : "Ingen."}</p>
            ) : (
              <ul className="divide-y divide-kant text-sm">
                {d.vurderinger.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span>
                      {dato(v.dato)} <span className="muted">{v.kilde}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="tabular-nums">{kr(v.estimertVerdi)}</span>
                      {skriv && (
                        <form action={slettVerdivurdering}>
                          <input type="hidden" name="vehicle_id" value={bil.id} />
                          <input type="hidden" name="id" value={v.id} />
                          <BekreftKnapp sporsmal="Slette verdivurderingen?" className="text-xs text-feil hover:underline">
                            Slett
                          </BekreftKnapp>
                        </form>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {skriv && <VerdivurderingSkjema vehicleId={bil.id} idag={idag} />}
          </section>

          {slettede.length > 0 && (
            <section className="card space-y-2">
              <h2 className="h2">Nylig slettet</h2>
              <p className="text-xs muted">Kan gjenopprettes i 30 dager etter sletting.</p>
              <ul className="divide-y divide-kant text-sm">
                {slettede.map((r) => {
                  const e = r.data as { kategori: Kategori; dato: string; datoPresisjon?: DatoPresisjon; belop: number };
                  return (
                    <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span>
                        {KATEGORI_NAVN[e.kategori]} · {datoMedPresisjon(e.dato, e.datoPresisjon ?? "dag")} · {kr(e.belop)}
                      </span>
                      <form action={gjenopprettAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="lenke text-xs">Gjenopprett</button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {kontrakt.length > 0 && (
            <section className="card space-y-2">
              <h2 className="h2">Kontrakt og notater</h2>
              {bil.notat && <p className="text-sm whitespace-pre-line">{bil.notat}</p>}
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                {kontrakt.map(([k, v]) => (
                  <Fragment key={k}>
                    <dt className="muted">{k}</dt>
                    <dd className="whitespace-pre-line">{v}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}

      {fane === "kostnader" && (
        <div className="space-y-6">
          <KostnaderFane bilId={bil.id} entries={d.entries} filter={kostnadFilter} vedleggPerEntry={vedleggPerEntry} idag={idag} periode={typeof sp.periode === "string" ? sp.periode : undefined} maaned={typeof sp.maaned === "string" ? sp.maaned : undefined} />
          <section className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="h2">Faste kostnader</h2>
              <p className="text-sm text-dempet">
                {postListe.length === 0 ? "Ingen gjentakende poster for denne bilen." : `${postListe.filter((p) => p.aktiv).length} aktive av ${postListe.length}.`}
              </p>
            </div>
            <Link href={`/kostnader/faste?bil=${bil.id}`} className="btn">
              Administrer faste kostnader
            </Link>
          </section>
        </div>
      )}

      {fane === "km" && (
        <div className="space-y-6">
          <section className="card space-y-3" aria-labelledby="km-tittel">
            <h2 id="km-tittel" className="h2">Registrer km</h2>
            {skriv ? <KmSkjema vehicleId={bil.id} idag={idag} /> : <p className="text-sm muted">Du har bare lesetilgang.</p>}
            <p className="text-xs text-dempet">Km-stand kan ikke være lavere enn forrige avlesning på eller før samme dato.</p>
          </section>
          <KmMaaneder avlesninger={d.kmPunkter} sluttDato={sluttDato} kmGrense={aktiv ? (gjeldende?.avtale.kmGrense ?? null) : null} />
          {aktiv && (
            <section className="card space-y-3" aria-labelledby="km-grense">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="km-grense" className="h2">Mot forsikringen</h2>
                <Link href={faneHref("forsikring")} scroll={false} className="lenke text-sm">Se forsikringen</Link>
              </div>
              {gjeldende ? <Grensebruk a={gjeldende} avlesninger={kmAvl} idag={idag} /> : <p className="text-sm text-dempet">Ingen forsikringsavtale gjelder i dag. Med en avtale vises km-grensen her.</p>}
            </section>
          )}
          <section className="card space-y-3" aria-labelledby="avlesninger-tittel">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="avlesninger-tittel" className="h2">Avlesninger</h2>
              <span className="text-sm text-dempet">{d.avlesninger.length} stk{k12 ? ` · ${km(k12.km)} siste 12 mnd` : ""}</span>
            </div>
            <KmTabell avlesninger={d.avlesninger} vehicleId={bil.id} skriv={skriv} endreHref={faneHref("km", "rediger=kjop")} />
          </section>
        </div>
      )}

      {fane === "forsikring" && (
        <div className="space-y-6">
          <ForsikringKort bilId={bil.id} avtaler={avtaler} vedlegg={d.vedlegg} avlesninger={kmAvl} idag={idag} kanRedigere={skriv} />
          {aktiv && d.kmEstimat && <GrenseRaad bilId={bil.id} estimat={d.kmEstimat} grense={gjeldende?.avtale.kmGrense ?? null} />}
        </div>
      )}

      {fane === "dokumenter" && (
        <div className="space-y-6">
          <section className="card space-y-3" aria-labelledby="dok-tittel">
            <div>
              <h2 id="dok-tittel" className="h2">Dokumenter</h2>
              <p className="text-xs muted">Kjøpekontrakt, kontrollseddel, tilstandsrapport, fakturaer og kvitteringer.</p>
            </div>
            <DokumentGalleri
              leverandorer={leverandorer}
              dokumenter={sorterDokumenter(dokumenter.map((x) => tilDokumentRad(x, { regnr: bil.regnr, entry: d.entries.find((e) => e.id === x.entryId), avtale: d.avtaler.find((a) => a.id === x.forsikringsavtaleId), bil: null, kanRedigere: skriv })))}
            />
            {skriv && <GalleriOpplasting vehicleId={bil.id} medType knapp="Velg dokument" leverandorer={leverandorer} />}
          </section>
        </div>
      )}

      {fane === "bilder" && (
        <div className="space-y-6">
          <section className="card space-y-3">
            <h2 className="h2">Bilder</h2>
            <p className="text-xs muted">Bytt hovedbilde fra «Rediger bil», eller velg «Gjør til hovedbilde» på et bilde her.</p>
            <VedleggListe vedlegg={galleri} vehicleId={bil.id} hovedbildeId={bil.hovedbildeId} visHovedbildeValg={skriv} />
            {skriv && <GalleriOpplasting vehicleId={bil.id} />}
          </section>
        </div>
      )}

      {skriv && aktiv && (sp.avslutt === "solgt" || sp.avslutt === "vraket") && (
        <SalgModal
          bil={{ id: bil.id, type: sp.avslutt, navn: bil.kallenavn ?? `${bil.merke} ${bil.modell}`, idag, naaKm: o.naaKm ?? null, kjopspris: bil.kjopspris != null ? bil.kjopspris / 100 : null, kjopsdato: bil.kjopsdato }}
        />
      )}
      {skriv && valgtAvtale !== undefined && (
        <AvtaleModal
          key={valgtAvtale?.avtale.id ?? "ny"}
          vehicleId={bil.id}
          avtale={valgtAvtale && avtaleSkjema(valgtAvtale, postListe.some((p) => p.forsikringsavtaleId === valgtAvtale.avtale.id && p.aktiv))}
          vedlegg={d.vedlegg.filter((a) => a.forsikringsavtaleId != null && a.forsikringsavtaleId === valgtAvtale?.avtale.id).map((a) => ({ id: a.id, navn: a.tittel ?? a.originalnavn, storrelse: a.storrelse }))}
          lopende={avtaler.find((a) => !a.avtale.tilDato)?.avtale.selskap ?? (avtaler.some((a) => !a.avtale.tilDato) ? "Den løpende avtalen" : null)}
        />
      )}
      {vistRedigering && <RedigerModal bil={modalData} start={vistRedigering} svvAktiv={await harSvvNokkel()} />}
    </div>
  );
}
