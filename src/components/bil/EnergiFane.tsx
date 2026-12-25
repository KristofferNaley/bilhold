import Link from "next/link";
import type { Entry } from "@/db/schema";
import { dato, km, kr } from "@/lib/format";
import { MIN_TROLIG_KWH_PER_100KM, energiType, forbruk, forbrukPerIntervall, kmPaaDato, ladingPerMaaned, ladingPerSted } from "@/lib/calc/energi";
import type { Avlesning } from "@/lib/calc/kmPerAar";
import { etAarTilbake } from "@/lib/calc/kostnadsgrupper";

const MND = ["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"];
const maaned = (m: string) => `${MND[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const tall = (n: number, des = 0) => n.toLocaleString("nb-NO", { minimumFractionDigits: des, maximumFractionDigits: des });
const krKwh = (o: number | null) => (o == null ? "–" : `${tall(o / 100, 2)} kr/kWh`);
const sum = (r: { belop: number }[]) => r.reduce((a, x) => a + x.belop, 0);

/** Innholdet på siden Lading og drivstoff: nøkkeltall, forbruk over tid, pris og fordeling. Periode styres av ?periode=. */
export function EnergiFane({ bilId, entries, avlesninger, idag, drivstofftype, periode }: { bilId: number; entries: Entry[]; avlesninger: Avlesning[]; idag: string; drivstofftype: string | null; periode?: string }) {
  const type = energiType(drivstofftype);
  const lading = entries.filter((e) => e.kategori === "lading");
  const drivstoff = entries.filter((e) => e.kategori === "drivstoff");
  const alle = [...lading, ...drivstoff];
  if (alle.length === 0) {
    return (
      <section className="card space-y-1">
        <h2 className="h2">{type.tekst}</h2>
        <p className="text-sm text-dempet">{type.elektrisk ? "Ingen lading er registrert ennå." : "Ingen drivstoffutgifter er registrert ennå."}</p>
      </section>
    );
  }
  const aar = [...new Set(alle.map((e) => e.dato.slice(0, 4)))].sort().reverse();
  const valgt = periode === "12" || (periode && aar.includes(periode)) ? periode : "alt";
  const grense = etAarTilbake(idag);
  const iPerioden = (d: string) => (valgt === "alt" ? true : valgt === "12" ? d > grense : d.startsWith(valgt));

  const rader = lading.filter((e) => iPerioden(e.dato)).map((e) => ({ dato: e.dato, belop: e.belop, kwh: e.kwh, ladested: e.ladested }));
  const driv = drivstoff.filter((e) => iPerioden(e.dato));
  const medKwh = rader.filter((r) => (r.kwh ?? 0) > 0);
  const kwh = medKwh.reduce((a, r) => a + r.kwh!, 0);
  const snittPris = kwh > 0 ? Math.round(sum(medKwh) / kwh) : null;
  const beregnet = forbruk(rader, avlesninger);
  const ufullstendig = beregnet != null && beregnet.kwhPer100Km < MIN_TROLIG_KWH_PER_100KM;
  const fb = ufullstendig ? null : beregnet;
  // For drivstoff finnes ikke liter, så bare kostnad per km (km interpolert mellom avlesningene)
  const drivDatoer = driv.map((e) => e.dato).sort();
  const drivKm = drivDatoer.length > 1 ? (kmPaaDato(avlesninger, drivDatoer.at(-1)!) ?? 0) - (kmPaaDato(avlesninger, drivDatoer[0]!) ?? 0) : 0;

  const intervaller = forbrukPerIntervall(lading, avlesninger).filter((i) => iPerioden(i.til));
  const maksForbruk = Math.max(...intervaller.map((i) => i.kwhPer100Km), 1);
  const mnd = ladingPerMaaned([...rader, ...driv.map((e) => ({ dato: e.dato, belop: e.belop, kwh: null, ladested: null }))]);
  const maksMnd = Math.max(...mnd.map((m) => m.belop), 1);
  const steder = ladingPerSted(rader);
  const totalt = sum(rader) + sum(driv);

  const Tall = ({ navn, verdi, hint }: { navn: string; verdi: string | null; hint?: string }) => (
    <div className="card space-y-0.5">
      <div className="text-xs text-dempet">{navn}</div>
      <div className="text-xl font-bold tabular-nums">{verdi ?? <span className="text-base font-normal text-dempet italic">ikke beregnet</span>}</div>
      {hint && <div className="text-xs text-dempet">{hint}</div>}
    </div>
  );

  return (
    <div className="space-y-6">
      <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1" aria-label="Periode">
        {[["alt", "Alt"], ["12", "Siste 12 mnd"], ...aar.map((a) => [a, a])].map(([id, navn]) => (
          <Link
            key={id}
            href={`/lading?bil=${bilId}${id === "alt" ? "" : `&periode=${id}`}`}
            scroll={false}
            aria-current={valgt === id ? "page" : undefined}
            className={`min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${valgt === id ? "border-accent bg-accent text-accent-tekst" : "border-kant-sterk hover:bg-kant/50"}`}
          >
            {navn}
          </Link>
        ))}
      </nav>

      <section aria-label="Nøkkeltall" className="grid grid-cols-2 gap-3.5 lg:grid-cols-3">
        <Tall navn="Kostnad" verdi={kr(totalt)} hint={`${rader.length + driv.length} ${type.elektrisk && !type.fossil ? "ladinger" : "oppføringer"}`} />
        {type.elektrisk && <Tall navn="Ladet" verdi={`${tall(kwh)} kWh`} />}
        {type.elektrisk && <Tall navn="Snittpris" verdi={snittPris == null ? null : krKwh(snittPris)} />}
        {type.elektrisk && <Tall navn="Forbruk" verdi={fb ? `${tall(fb.kwhPer100Km, 1)} kWh/100 km` : null} hint={fb ? "Inkludert ladetap" : ufullstendig ? "Det mangler trolig ladinger" : "Trenger 3 ladinger og 200 km"} />}
        {type.elektrisk && <Tall navn="Energikostnad per km" verdi={fb ? `${tall(fb.orePerKm / 100, 2)} kr/km` : null} hint={fb ? `Over ${km(fb.km)}` : undefined} />}
        {type.fossil && driv.length > 0 && <Tall navn="Drivstoff per km" verdi={drivKm >= 200 ? `${tall(sum(driv.filter((e) => e.dato > drivDatoer[0]!)) / drivKm / 100, 2)} kr/km` : null} hint={drivKm >= 200 ? `Over ${km(drivKm)}` : "Trenger km-avlesninger"} />}
      </section>

      {ufullstendig && (
        <p role="note" className="rounded-xl border border-advarsel/50 bg-advarsel-flate p-3 text-sm text-advarsel">
          Registrert lading gir bare {tall(beregnet.kwhPer100Km, 1)} kWh/100 km over {km(beregnet.km)}. Det er lavere enn en elbil bruker, så en del av ladingen er trolig ikke registrert, for eksempel lading betalt med en annen brikke. Forbruk og kr per km vises derfor ikke for denne perioden.
        </p>
      )}

      {type.elektrisk && (
        <section className="card space-y-3" aria-labelledby="forbruk-tittel">
          <div>
            <h2 id="forbruk-tittel" className="h2">Forbruk over tid</h2>
            <p className="text-xs text-dempet">Mellom km-avlesningene dine. Flere avlesninger gir finere oppløsning. Ladinger som ikke er registrert, gir for lavt forbruk.</p>
          </div>
          {intervaller.length === 0 ? (
            <p className="text-sm text-dempet">For få km-avlesninger i perioden. Det trengs minst 60 dager og 1 000 km mellom to avlesninger.</p>
          ) : (
            <ul className="space-y-3">
              {intervaller.map((i) => {
                const mangler = i.kwhPer100Km < MIN_TROLIG_KWH_PER_100KM;
                return (
                  <li key={i.til} className="space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                      <span>{dato(i.fra)} – {dato(i.til)}</span>
                      <span className="tabular-nums text-dempet">
                        {mangler ? (
                          <>ufullstendig: {tall(i.kwhPer100Km, 1)} kWh/100 km registrert · {km(i.km)}</>
                        ) : (
                          <><strong className="text-tekst">{tall(i.kwhPer100Km, 1)} kWh/100 km</strong> · {tall(i.orePerKm / 100, 2)} kr/km · {km(i.km)}</>
                        )}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-kant"><div className={`h-2 rounded-full bg-lopende ${mangler ? "opacity-30" : ""}`} style={{ width: `${(i.kwhPer100Km / maksForbruk) * 100}%` }} /></div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {type.elektrisk && steder.length > 0 && (
        <section className="card space-y-3" aria-labelledby="sted-tittel">
          <h2 id="sted-tittel" className="h2">Hvor du lader</h2>
          <ul className="space-y-3">
            {steder.map((s) => (
              <li key={s.sted} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="capitalize">{s.sted} <span className="text-dempet">· {kwh > 0 ? tall((s.kwh / kwh) * 100) : 0} %</span></span>
                  <span className="tabular-nums text-dempet">{tall(s.kwh)} kWh · {krKwh(s.orePerKwh)} · <span className="text-tekst">{kr(s.belop)}</span></span>
                </div>
                <div className="h-2 rounded-full bg-kant"><div className="h-2 rounded-full bg-lopende" style={{ width: `${kwh > 0 ? (s.kwh / kwh) * 100 : 0}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card space-y-3" aria-labelledby="mnd-tittel">
        <h2 id="mnd-tittel" className="h2">Per måned</h2>
        {mnd.length === 0 ? (
          <p className="text-sm text-dempet">Ingenting i perioden.</p>
        ) : (
          <ul className="space-y-2.5">
            {mnd.map((m) => (
              <li key={m.maaned} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="capitalize">{maaned(m.maaned)}</span>
                  <span className="tabular-nums text-dempet">
                    {m.kwh > 0 && <>{tall(m.kwh)} kWh · {krKwh(m.orePerKwh)} · </>}
                    <span className="text-tekst">{kr(m.belop)}</span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-kant"><div className="h-1.5 rounded-full bg-lopende" style={{ width: `${(m.belop / maksMnd) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
