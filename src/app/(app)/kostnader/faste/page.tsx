import Link from "next/link";
import { krevBruker } from "@/lib/auth";
import { bilerTilMeny } from "@/lib/data";
import { poster } from "@/lib/okonomi-tjenester";
import { iDag } from "@/lib/dato";
import { aarsbelop } from "@/lib/gjentakende";
import { KATEGORI_NAVN, dato, kr } from "@/lib/format";
import { BekreftKnapp } from "@/components/knapper";
import { fjernPost, settPostAktiv } from "@/app/(app)/biler/[id]/okonomi-actions";
import { PostSkjema } from "@/app/(app)/biler/[id]/OkonomiSkjemaer";
import { oreTilInput } from "@/lib/skjema";

export const metadata = { title: "Faste kostnader – Bilhold" };
export const dynamic = "force-dynamic";

const FREKVENS = { maanedlig: "månedlig", kvartalsvis: "kvartalsvis", aarlig: "årlig" } as const;

export default async function FasteKostnader({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const bruker = await krevBruker();
  const sp = await searchParams;
  const biler = (await bilerTilMeny(bruker.id)).filter((b) => b.aktiv);
  const valgt = biler.find((b) => String(b.id) === sp.bil) ?? biler.find((b) => b.erAktivBil) ?? biler[0];
  if (!valgt) return <p className="muted">Ingen aktive biler.</p>;
  const idag = iDag();
  const liste = await poster(bruker.id, valgt.id);
  const redigerId = Number(sp.rediger);
  const redigerer = liste.find((p) => p.id === redigerId);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Faste kostnader</h1>
        <nav className="flex flex-wrap gap-1.5" aria-label="Velg bil">
          {biler.map((b) => (
            <Link key={b.id} href={`/kostnader/faste?bil=${b.id}`} aria-current={b.id === valgt.id ? "page" : undefined} className={`rounded-full border px-3 py-1.5 text-sm ${b.id === valgt.id ? "border-accent bg-accent text-accent-tekst" : "border-kant-sterk"}`}>
              {b.kallenavn ?? `${b.merke} ${b.modell}`}
            </Link>
          ))}
        </nav>
      </div>
      <p className="text-sm text-dempet">Forsikring, garasjeleie og abonnement blir lagt inn som løpende kostnader hver periode. Jobben kjører automatisk og lager aldri samme periode to ganger.</p>

      <section className="card space-y-3">
        {liste.length === 0 ? (
          <p className="text-sm text-dempet">Ingen faste kostnader for denne bilen.</p>
        ) : (
          <ul className="divide-y divide-kant">
            {liste.map((p) => (
              <li key={p.id} className={`flex flex-wrap items-center gap-3 py-3 ${p.aktiv ? "" : "opacity-60"}`}>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{p.beskrivelse || KATEGORI_NAVN[p.kategori]}{p.erForsikring && <span className="ml-2 rounded bg-kant px-1.5 py-0.5 text-[10px]">fra forsikring</span>}</div>
                  <div className="text-sm text-dempet">
                    {kr(p.belop)} {FREKVENS[p.frekvens]} · {kr(aarsbelop(p.belop, p.frekvens))} per år ·{" "}
                    {/* En fast kostnad fra en forsikring som er byttet før den rakk å starte */}
                    {p.sluttDato && p.sluttDato < p.startDato ? `starter ikke, avtalen slutter ${dato(p.sluttDato)}` : `fra ${dato(p.startDato)}${p.sluttDato ? ` til ${dato(p.sluttDato)}` : ""}`}
                  </div>
                </div>
                <div className="flex gap-3 text-sm">
                  <Link href={`/kostnader/faste?bil=${valgt.id}&rediger=${p.id}`} className="lenke">Rediger</Link>
                  <form action={settPostAktiv}>
                    <input type="hidden" name="post_id" value={p.id} />
                    <input type="hidden" name="aktiv" value={p.aktiv ? "0" : "1"} />
                    <button className="lenke">{p.aktiv ? "Sett på pause" : "Aktiver"}</button>
                  </form>
                  <form action={fjernPost}>
                    <input type="hidden" name="post_id" value={p.id} />
                    <BekreftKnapp sporsmal="Slette den faste kostnaden? Oppføringer som allerede er laget beholdes." className="text-feil hover:underline">Slett</BekreftKnapp>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-3" aria-labelledby="ny-post">
        <h2 id="ny-post" className="h2">{redigerer ? "Rediger fast kostnad" : "Ny fast kostnad"}</h2>
        <PostSkjema
          key={redigerer?.id ?? "ny"}
          vehicleId={valgt.id}
          idag={idag}
          start={redigerer ? { id: redigerer.id, kategori: redigerer.kategori, beskrivelse: redigerer.beskrivelse ?? "", belop: oreTilInput(redigerer.belop), frekvens: redigerer.frekvens, start_dato: redigerer.startDato, slutt_dato: redigerer.sluttDato ?? "" } : undefined}
        />
      </section>
    </div>
  );
}
