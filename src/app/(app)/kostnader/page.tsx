import Link from "next/link";
import { krevBruker } from "@/lib/auth";
import { kostnaderForBruker } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { KATEGORI_GRUPPE, REPARASJONSTYPE_NAVN, type Kategori } from "@/lib/kategorier";
import { KATEGORI_KORT, KATEGORI_NAVN, dato, datoMedPresisjon, kr } from "@/lib/format";
import {
  aarMedData,
  faneSummer,
  iPeriode,
  kategorierMedData,
  reparasjonstyperMedData,
  lesFane,
  lesKategori,
  lesPeriode,
  nyesteFoerst,
  perMaaned,
  periodeNokkel,
  raderIFane,
  sok,
  utenMaaned,
  type Fane,
  type KostnadRad,
} from "@/lib/kostnader";
import { kostnadPerGruppe } from "@/lib/calc/kostnadsgrupper";
import { FilterVelger } from "@/components/FilterVelger";
import { MaanedOversikt, kategoriListe } from "@/components/bil/MaanedOversikt";
import { KategoriMerke } from "@/components/ui";

export const metadata = { title: "Kostnader – Bilhold" };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const en = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const FANE_NAVN: Record<Fane, string> = { oversikt: "Oversikt", hendelser: "Hendelser", lopende: "Løpende", alle: "Alle" };
const FANE_AKTIV: Record<Fane, string> = {
  oversikt: "bg-tekst text-bg",
  hendelser: "bg-hendelse text-accent-tekst",
  lopende: "bg-lopende text-accent-tekst",
  alle: "bg-tekst text-bg",
};

export default async function Kostnader({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const idag = iDag();
  const bruker = await krevBruker();
  const { biler, entries, vedleggPerEntry } = await kostnaderForBruker(bruker.id);

  if (biler.length === 0) {
    return (
      <div className="card mx-auto max-w-md space-y-3 text-center">
        <h1 className="text-xl font-semibold">Ingen biler ennå</h1>
        <Link href="/biler/ny" className="btn-primary">
          + Legg til bil
        </Link>
      </div>
    );
  }

  // Valg fra adressen
  const standardBil = String((biler.find((b) => !b.salgsdato) ?? biler[0]!).id);
  const bilParam = en(sp.bil);
  const bilValg = bilParam === "alle" || biler.some((b) => String(b.id) === bilParam) ? bilParam! : standardBil;
  const periode = lesPeriode(en(sp.periode), idag);
  const fane = lesFane(en(sp.fane));
  const q = en(sp.q) ?? "";
  const samle = en(sp.samle) !== "0";

  const bilRader: KostnadRad[] = entries.filter((e) => bilValg === "alle" || String(e.vehicleId) === bilValg);
  const aar = aarMedData(bilRader);
  const rader = bilRader.filter((e) => iPeriode(e.dato, periode, idag)).sort(nyesteFoerst);
  const bilNavn = new Map(biler.map((b) => [b.id, `${b.merke} ${b.modell}`]));
  const valgtBil = biler.find((b) => String(b.id) === bilValg);
  const visBil = bilValg === "alle";

  const lenke = (endre: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const na: Record<string, string | null> = { bil: bilValg, periode: periodeNokkel(periode), fane, kategori: en(sp.kategori) ?? null, type: "kategori" in endre ? null : (en(sp.type) ?? null), q: q || null, samle: samle ? null : "0", ...endre };
    for (const [k, v] of Object.entries(na)) if (v) p.set(k, v);
    return `/kostnader?${p.toString()}`;
  };

  const summer = faneSummer(rader);
  const perioder = [
    ...aar.map((a) => ({ verdi: String(a), tekst: String(a) })),
    ...(aar.includes(Number(idag.slice(0, 4))) ? [] : [{ verdi: idag.slice(0, 4), tekst: idag.slice(0, 4) }]),
    { verdi: "12m", tekst: "Siste 12 mnd" },
    { verdi: "alle", tekst: bilValg === "alle" ? "Alt" : "Hele eierperioden" },
  ].sort((a, b) => (/^\d/.test(a.verdi) && /^\d/.test(b.verdi) ? Number(b.verdi) - Number(a.verdi) : 0));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[13px] text-dempet">{valgtBil ? `${valgtBil.merke} ${valgtBil.modell} · ${valgtBil.regnr}` : "Alle biler"}</div>
          <h1 className="mt-0.5 text-[28px] font-bold">Kostnader</h1>
        </div>
        <FilterVelger
          bil={bilValg}
          biler={[...biler.map((b) => ({ verdi: String(b.id), tekst: `${b.merke} ${b.modell}` })), { verdi: "alle", tekst: "Alle biler" }]}
          periode={periodeNokkel(periode)}
          perioder={perioder}
        />
      </header>

      <nav aria-label="Kostnadstype" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-kant bg-flate p-1">
        {[{ fane: "oversikt" as const, belop: null }, ...summer].map((s) => (
          <Link
            key={s.fane}
            href={lenke({ fane: s.fane, kategori: null })}
            aria-current={fane === s.fane ? "page" : undefined}
            className={`min-h-10 rounded-lg px-4 py-2 text-sm font-semibold ${fane === s.fane ? FANE_AKTIV[s.fane] : "text-dempet hover:bg-kant/50 hover:text-tekst"}`}
          >
            {FANE_NAVN[s.fane]}{s.belop != null && <span className="font-medium"> · {kr(s.belop)}</span>}
          </Link>
        ))}
      </nav>

      {rader.length === 0 ? (
        <section className="card">
          <p className="text-sm muted">Ingen oppføringer i denne perioden.</p>
        </section>
      ) : fane === "oversikt" ? (
        <MaanedOversikt rader={bilRader} periode={periode} idag={idag} valgt={en(sp.maaned)} kolonneHref={(maaned) => lenke({ maaned, kategori: null })} listeHref={(k) => kategoriListe(bilValg, periodeNokkel(periode), k)} />
      ) : fane === "hendelser" ? (
        <Hendelser rader={rader} q={q} skjult={{ bil: bilValg, periode: periodeNokkel(periode), fane: "hendelser", ...(en(sp.kategori) ? { kategori: en(sp.kategori)! } : {}), ...(en(sp.type) ? { type: en(sp.type)! } : {}) }} type={en(sp.type)} kategori={lesKategori(en(sp.kategori))} lenke={lenke} bilNavn={bilNavn} visBil={visBil} vedlegg={vedleggPerEntry} />
      ) : fane === "lopende" ? (
        <Lopende rader={rader} kategori={lesKategori(en(sp.kategori))} samle={samle} lenke={lenke} bilNavn={bilNavn} visBil={visBil} idag={idag} vedlegg={vedleggPerEntry} />
      ) : (
        <Alle rader={rader} bilNavn={bilNavn} visBil={visBil} vedlegg={vedleggPerEntry} />
      )}
    </div>
  );
}

type Lenke = (endre: Record<string, string | null>) => string;
interface Felles {
  rader: KostnadRad[];
  bilNavn: Map<number, string>;
  visBil: boolean;
  vedlegg: Map<number, number>;
}

function Chip({ href, aktiv, farge = "bg-hendelse", children }: { href: string; aktiv: boolean; farge?: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={aktiv ? "page" : undefined}
      className={`inline-flex min-h-9 items-center rounded-full border px-3.5 py-1.5 text-[13px] font-medium ${aktiv ? `${farge} border-transparent text-accent-tekst` : "border-kant-sterk bg-flate text-tekst hover:bg-kant/50"}`}
    >
      {children}
    </Link>
  );
}

const th = "px-2.5 py-3 text-left text-xs font-medium text-dempet";
const td = "px-2.5 py-3 align-top text-sm";

function AnslattDato({ r }: { r: Pick<KostnadRad, "datoPresisjon"> }) {
  if (r.datoPresisjon === "dag") return null;
  return <span className="ml-1.5 rounded bg-advarsel-flate px-1.5 py-0.5 text-[11px] text-advarsel">anslått dato</span>;
}

function RadTabell({ rader, medKategori, visBil, bilNavn, vedlegg }: Felles & { medKategori: boolean }) {
  const sum = rader.reduce((a, r) => a + r.belop, 0);
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabell, kan rulles sideveis">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-kant">
            <th scope="col" className={th}>Dato</th>
            {medKategori && <th scope="col" className={th}>Kategori</th>}
            <th scope="col" className={th}>Beskrivelse</th>
            {visBil && <th scope="col" className={`${th} hidden md:table-cell`}>Bil</th>}
            <th scope="col" className={`${th} hidden sm:table-cell`}>Sted/kilde</th>
            <th scope="col" className={`${th} hidden sm:table-cell`}>Vedlegg</th>
            <th scope="col" className={`${th} text-right`}>Beløp</th>
          </tr>
        </thead>
        <tbody>
          {rader.map((r) => (
            <tr key={r.id} className="border-b border-kant last:border-0">
              <td className={`${td} whitespace-nowrap`}>
                <Link href={`/oppforing/${r.id}/rediger`} className="hover:underline">
                  {datoMedPresisjon(r.dato, r.datoPresisjon)}
                </Link>
                <AnslattDato r={r} />
              </td>
              {medKategori && (
                <td className={td}>
                  <KategoriMerke kategori={r.kategori} reparasjonstype={r.reparasjonstype} />
                </td>
              )}
              <td className={td}>
                {r.notat ?? <span className="text-dempet">–</span>}
                {visBil && <div className="mt-0.5 text-xs text-dempet md:hidden">{bilNavn.get(r.vehicleId)}</div>}
              </td>
              {visBil && <td className={`${td} hidden md:table-cell`}>{bilNavn.get(r.vehicleId)}</td>}
              <td className={`${td} hidden sm:table-cell`}>{r.verksted ?? r.kilde ?? <span className="text-dempet">–</span>}</td>
              <td className={`${td} hidden sm:table-cell`}>{vedlegg.get(r.id) ? `${vedlegg.get(r.id)} fil${vedlegg.get(r.id) === 1 ? "" : "er"}` : "–"}</td>
              <td className={`${td} text-right font-semibold whitespace-nowrap tabular-nums`}>{kr(r.belop)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-kant-sterk font-bold">
            <th scope="row" className={`${td} text-left`} colSpan={medKategori ? 2 : 1}>
              Sum ({rader.length})
            </th>
            <td className={td} colSpan={visBil ? 4 : 3} />
            <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{kr(sum)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Hendelser({ rader, q, kategori, type, lenke, skjult, ...felles }: Felles & { q: string; type?: string; kategori: Kategori | null; lenke: Lenke; skjult: Record<string, string> }) {
  const hendelser = raderIFane(rader, "hendelser");
  const katerier = kategorierMedData(hendelser, "hendelse");
  const valgt = kategori && KATEGORI_GRUPPE[kategori] === "hendelse" ? kategori : null;
  const typer = valgt === "reparasjon" ? reparasjonstyperMedData(hendelser) : [];
  const valgtType = typer.find((t) => t === type) ?? null;
  const vist = sok(hendelser.filter((r) => (!valgt || r.kategori === valgt) && (!valgtType || r.reparasjonstype === valgtType)), q);
  return (
    <section className="card flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[13px] text-dempet">Kategori</span>
        <Chip href={lenke({ kategori: null })} aktiv={!valgt}>
          Alle hendelser
        </Chip>
        {katerier.map((k) => (
          <Chip key={k} href={lenke({ kategori: k })} aktiv={valgt === k}>
            {KATEGORI_KORT[k]}
          </Chip>
        ))}
        <form action="/kostnader" method="get" role="search" className="ml-auto">
          {Object.entries(skjult).map(([n, v]) => (
            <input key={n} type="hidden" name={n} value={v} />
          ))}
          <input type="search" name="q" defaultValue={q} aria-label="Søk i hendelser" placeholder="Søk verksted, beskrivelse …" className="input min-w-56 py-2 text-sm" />
        </form>
      </div>
      {typer.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] text-dempet">Type</span>
          <Chip href={lenke({ type: null })} aktiv={!valgtType}>
            Alle reparasjoner
          </Chip>
          {typer.map((t) => (
            <Chip key={t} href={lenke({ type: t })} aktiv={valgtType === t}>
              {REPARASJONSTYPE_NAVN[t]}
            </Chip>
          ))}
        </div>
      )}
      {vist.length === 0 ? <p className="text-sm muted">Ingen treff.</p> : <RadTabell rader={vist} medKategori {...felles} />}
      <p className="text-[13px] text-dempet">Bompenger og parkering vises ikke her. De ligger under Løpende, hver for seg.</p>
    </section>
  );
}

function Lopende({ rader, kategori, samle, lenke, idag, ...felles }: Felles & { kategori: Kategori | null; samle: boolean; lenke: Lenke; idag: string }) {
  const lopende = raderIFane(rader, "lopende");
  // Bompenger og parkering først, hver for seg, så de øvrige
  const kategorier = kategorierMedData(lopende, "lopende").sort((a, b) => Number(["bompenger", "parkering"].includes(b)) - Number(["bompenger", "parkering"].includes(a)) || 0);
  if (kategorier.length === 0) return <section className="card"><p className="text-sm muted">Ingen løpende utgifter i denne perioden.</p></section>;
  // Alltid nøyaktig én kategori om gangen: aldri bompenger og parkering i samme tabell eller sum
  const valgt = kategori && kategorier.includes(kategori) ? kategori : kategorier[0]!;
  const vist = lopende.filter((r) => r.kategori === valgt);
  const kanSamles = valgt === "bompenger";
  return (
    <section className="card flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[13px] text-dempet">Kategori</span>
        {kategorier.map((k) => (
          <Chip key={k} href={lenke({ kategori: k })} aktiv={valgt === k} farge="bg-lopende">
            {KATEGORI_KORT[k]}
          </Chip>
        ))}
        {kanSamles && (
          <Link href={lenke({ kategori: valgt, samle: samle ? "0" : null })} scroll={false} className="ml-auto inline-flex min-h-9 items-center gap-2 text-[13px]">
            <span aria-hidden className={`flex h-4 w-4 items-center justify-center rounded border ${samle ? "border-accent bg-accent text-accent-tekst" : "border-kant-sterk"}`}>
              {samle && "✓"}
            </span>
            Slå sammen per måned
            <span className="sr-only">{samle ? " (på)" : " (av)"}</span>
          </Link>
        )}
      </div>
      <h2 className="sr-only">{KATEGORI_NAVN[valgt]}</h2>
      {kanSamles && samle ? <MaanedTabell rader={vist} {...felles} idag={idag} /> : <RadTabell rader={vist} medKategori={false} {...felles} />}
    </section>
  );
}

function MaanedTabell({ rader, visBil, bilNavn, idag }: Felles & { idag: string }) {
  const maaneder = perMaaned(rader);
  const rest = utenMaaned(rader);
  const sum = rader.reduce((a, r) => a + r.belop, 0);
  const MND = ["Januar", "Februar", "Mars", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Desember"];
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabell, kan rulles sideveis">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-kant">
            <th scope="col" className={th}>Måned</th>
            {visBil && <th scope="col" className={`${th} hidden md:table-cell`}>Bil</th>}
            <th scope="col" className={`${th} hidden sm:table-cell`}>Kilde</th>
            <th scope="col" className={`${th} hidden text-right sm:table-cell`}>Oppføringer</th>
            <th scope="col" className={th}>Datogrunnlag</th>
            <th scope="col" className={`${th} text-right`}>Beløp</th>
          </tr>
        </thead>
        <tbody>
          {maaneder.map((m) => {
            const pagaar = m.maaned === idag.slice(0, 7);
            return (
              <tr key={`${m.vehicleId}-${m.maaned}`} className="border-b border-kant last:border-0">
                <th scope="row" className={`${td} text-left font-medium whitespace-nowrap`}>
                  {MND[Number(m.maaned.slice(5)) - 1]} {m.maaned.slice(0, 4)}
                  {visBil && <div className="text-xs font-normal text-dempet md:hidden">{bilNavn.get(m.vehicleId)}</div>}
                </th>
                {visBil && <td className={`${td} hidden md:table-cell`}>{bilNavn.get(m.vehicleId)}</td>}
                <td className={`${td} hidden sm:table-cell`}>{m.kilder.join(", ") || "–"}</td>
                <td className={`${td} hidden text-right tabular-nums sm:table-cell`}>{m.antall}</td>
                <td className={`${td} text-[13px] ${pagaar || !m.harEksaktDato ? "text-advarsel" : "text-dempet"}`}>
                  {pagaar && m.sisteDato ? `t.o.m. ${dato(m.sisteDato).slice(0, 5)}` : m.harEksaktDato ? "eksakt dato" : "anslått dato"}
                </td>
                <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{kr(m.belop)}</td>
              </tr>
            );
          })}
          {rest.map((r) => (
            <tr key={r.id} className="border-b border-kant last:border-0">
              <th scope="row" className={`${td} text-left font-medium`}>
                <Link href={`/oppforing/${r.id}/rediger`} className="hover:underline">
                  {datoMedPresisjon(r.dato, r.datoPresisjon)}
                </Link>
              </th>
              {visBil && <td className={`${td} hidden md:table-cell`}>{bilNavn.get(r.vehicleId)}</td>}
              <td className={`${td} hidden sm:table-cell`}>{r.verksted ?? r.kilde ?? "–"}</td>
              <td className={`${td} hidden text-right sm:table-cell`}>1</td>
              <td className={`${td} text-[13px] text-advarsel`}>kan ikke plasseres i en måned</td>
              <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{kr(r.belop)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-kant-sterk font-bold">
            <th scope="row" className={`${td} text-left`}>Sum bompenger</th>
            <td className={`${td} hidden sm:table-cell`} colSpan={visBil ? 2 : 1} />
            <td className={`${td} hidden text-right tabular-nums sm:table-cell`}>{rader.length}</td>
            <td className={td} />
            <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{kr(sum)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Alle({ rader, ...felles }: Felles) {
  const g = kostnadPerGruppe(rader);
  const total = g.hendelse.belop + g.lopende.belop;
  return (
    <section className="card flex flex-col gap-4">
      <p className="text-sm text-tekst">
        Alle {rader.length} oppføringer. <span className="text-hendelse">Helfarget er hendelser</span>, <span className="text-lopende">stripet er løpende</span>.
      </p>
      <div role="img" aria-label={`Hendelser ${kr(g.hendelse.belop)}, løpende ${kr(g.lopende.belop)}`} className="flex h-3.5 gap-0.5 overflow-hidden rounded-[7px]">
        {g.hendelse.belop > 0 && <div style={{ flex: g.hendelse.belop }} className="bg-hendelse" />}
        {g.lopende.belop > 0 && <div style={{ flex: g.lopende.belop }} className="bg-lopende stripet" />}
      </div>
      <div className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
        {[g.hendelse, g.lopende].map((gr) => (
          <dl key={gr.gruppe} className="space-y-1.5">
            <div className="flex justify-between font-semibold">
              <dt>{gr.gruppe === "hendelse" ? "Hendelser" : "Løpende"}</dt>
              <dd className="tabular-nums">{kr(gr.belop)}</dd>
            </div>
            {gr.kategorier.map((k) => (
              <div key={k.kategori} className="flex justify-between text-dempet">
                <dt>{KATEGORI_KORT[k.kategori]}</dt>
                <dd className="tabular-nums">{kr(k.belop)}</dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
      <p className="sr-only">Totalt {kr(total)}</p>
      <RadTabell rader={rader.slice(0, 200)} medKategori {...felles} />
      {rader.length > 200 && <p className="text-[13px] text-dempet">Viser de 200 nyeste. Bruk periode eller fane for å begrense.</p>}
    </section>
  );
}
