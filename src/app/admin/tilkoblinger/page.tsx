import Link from "next/link";
import { BekreftKnapp } from "@/components/knapper";
import { HENDELSE_TYPER } from "@/db/schema";
import { alleTilkoblinger } from "@/lib/admin";
import { LOGG_DAGER, hentHendelser } from "@/lib/logg";
import { krevAdmin } from "@/lib/auth";
import { tid } from "@/lib/tid";
import { kobleFraAdmin } from "../actions";
import { Hendelser } from "../Hendelser";
import { Overskrift } from "../Overskrift";

export const metadata = { title: "Tilkoblinger – Bilhold" };
export const dynamic = "force-dynamic";

const FILTER = [
  [undefined, "Alle"],
  ["innlogging", "Innlogging"],
  ["mcp", "MCP"],
  ["svv", "Vegvesen"],
  ["system", "System"],
] as const;

export default async function Tilkoblinger({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  await krevAdmin();
  const valgt = (await searchParams).type;
  const type = HENDELSE_TYPER.find((t) => t === valgt);
  const [tilkoblinger, hendelser] = await Promise.all([alleTilkoblinger(), hentHendelser(type)]);
  return (
    <>
      <Overskrift tittel="Tilkoblinger og logg">Hvem har tilgang, og hva har skjedd.</Overskrift>
      <section className="card space-y-2">
        <h2 className="h2">Aktive tilkoblinger (MCP)</h2>
        {tilkoblinger.length === 0 ? (
          <p className="text-sm muted">Ingen er koblet til.</p>
        ) : (
          <ul className="divide-y divide-kant">
            {tilkoblinger.map((k) => (
              <li key={`${k.id}-${k.brukerId}`} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div>
                  <div className="font-medium">
                    {k.navn}, {k.bruker}
                  </div>
                  <div className="text-xs muted">
                    Koblet til {tid(k.opprettet)} · sist brukt {tid(k.sistBrukt)}
                  </div>
                </div>
                <form action={kobleFraAdmin}>
                  <input type="hidden" name="id" value={k.id} />
                  <input type="hidden" name="bruker_id" value={k.brukerId} />
                  <BekreftKnapp sporsmal={`Koble fra ${k.navn} for ${k.bruker}? Tilgangen stoppes med en gang.`}>Koble fra</BekreftKnapp>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card space-y-3">
        <h2 className="h2">Logg</h2>
        <nav aria-label="Filtrer loggen" className="flex flex-wrap gap-2">
          {FILTER.map(([verdi, tekst]) => (
            <Link
              key={tekst}
              href={verdi ? `/admin/tilkoblinger?type=${verdi}` : "/admin/tilkoblinger"}
              aria-current={type === verdi ? "page" : undefined}
              className={`btn ${type === verdi ? "bg-accent-mykt" : ""}`}
            >
              {tekst}
            </Link>
          ))}
        </nav>
        <Hendelser rader={hendelser} />
        <p className="text-xs muted">Loggen lagres i {LOGG_DAGER} dager. De 100 nyeste vises.</p>
      </section>
    </>
  );
}
