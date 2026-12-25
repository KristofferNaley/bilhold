import Link from "next/link";
import { oversikt, visStorrelse } from "@/lib/admin";
import { krevAdmin } from "@/lib/auth";
import { tid } from "@/lib/tid";
import { Hendelser } from "./Hendelser";
import { Overskrift } from "./Overskrift";

export const metadata = { title: "Admin – Bilhold" };
export const dynamic = "force-dynamic";

function Kort({ navn, status, ok, verdi, hint }: { navn: string; status: string; ok: boolean; verdi: string; hint: string }) {
  return (
    <div className="card space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{navn}</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ok ? "bg-ok-flate text-ok" : "bg-advarsel-flate text-advarsel"}`}>
          {ok ? "✓" : "●"} {status}
        </span>
      </div>
      <div className="tall text-2xl tabular-nums">{verdi}</div>
      <div className="text-xs muted">{hint}</div>
    </div>
  );
}

export default async function Oversikt() {
  await krevAdmin();
  const o = await oversikt();
  const lite = o.lager.ledig != null && o.lager.ledig < 1024 ** 3;
  const svvKlar = o.svv.satt && o.svv.leselig;
  // Under halvparten besvart regnes som en feil verdt å se på
  const svvSviktet = o.svvOppslag.antall > 0 && o.svvOppslag.ok * 2 < o.svvOppslag.antall;
  return (
    <>
      <Overskrift tittel="Oversikt">Er systemet friskt, og må du gjøre noe?</Overskrift>
      {o.handling.length === 0 ? (
        <p className="card text-sm">✓ Ingenting krever handling.</p>
      ) : (
        <section aria-label="Krever handling" className="space-y-2 rounded-2xl border border-advarsel/50 bg-advarsel-flate p-5">
          <h2 className="font-semibold">{o.handling.length} ting krever handling</h2>
          <ul className="space-y-1 text-sm">
            {o.handling.map((h) => (
              <li key={h.tekst}>
                {h.tekst}{" "}
                {h.href && (
                  <Link href={h.href} className="lenke">
                    Åpne
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Systemstatus" className="grid gap-4 sm:grid-cols-2">
        <Kort navn="Database" status="OK" ok verdi={`${o.database.ms} ms`} hint={`Postgres, ${visStorrelse(o.database.byte)}`} />
        <Kort
          navn="Backup"
          status={!o.backup ? "Mangler" : o.backup.forGammel ? "Sjekk" : "OK"}
          ok={!!o.backup && !o.backup.forGammel}
          verdi={o.backup ? tid(o.backup.tid) : "Aldri"}
          hint={o.backup ? `Database ${visStorrelse(o.backup.database)}, filer ${visStorrelse(o.backup.filer)}` : "Ingen vellykket backup registrert"}
        />
        <Kort
          navn="Dokumentlager"
          status={lite ? "Lite plass" : "OK"}
          ok={!lite}
          verdi={visStorrelse(o.lager.byte)}
          hint={`${o.lager.antall} filer${o.lager.ledig == null ? "" : ` · ${visStorrelse(o.lager.ledig)} ledig`}`}
        />
        <Kort
          navn="Vegvesen-oppslag"
          status={!svvKlar ? "Ikke satt opp" : svvSviktet ? "Sjekk" : "OK"}
          ok={svvKlar && !svvSviktet}
          verdi={!svvKlar ? "Manuelt" : o.svvOppslag.antall === 0 ? "Ingen oppslag" : `${o.svvOppslag.ok} av ${o.svvOppslag.antall} besvart`}
          hint={!svvKlar ? "Biler fylles ut for hånd" : `Siste 30 dager · siste svar ${tid(o.svvOppslag.sisteOk)}`}
        />
      </section>
      <section className="card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">Siste hendelser</h2>
          <Link href="/admin/tilkoblinger" className="lenke text-sm">
            Hele loggen
          </Link>
        </div>
        <Hendelser rader={o.hendelser} />
      </section>
    </>
  );
}
