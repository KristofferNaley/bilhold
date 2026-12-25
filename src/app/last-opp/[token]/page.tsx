import { hentOpplastingslenke } from "@/lib/dokumenter";
import { DOKUMENTTYPE_NAVN, KATEGORI_NAVN, dato, kr } from "@/lib/format";
import { LastOppSkjema } from "./LastOppSkjema";

export const metadata = { title: "Last opp – Bilhold", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Opplasting via engangslenke (f.eks. fra Claude). Krever ikke innlogging; lenken gjelder én bil i 24 timer. */
export default async function LastOpp({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const l = await hentOpplastingslenke(token);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6">
      <h1 className="mb-1 text-2xl font-semibold">Last opp</h1>
      {!l ? (
        <p className="mt-3 rounded-lg border border-feil/40 bg-feil-flate p-3 text-sm text-feil">
          Lenken er ugyldig eller utløpt. Be om en ny, eller last opp fra bilsiden i appen.
        </p>
      ) : (
        <>
          <p className="mb-4 text-sm muted">
            Til <strong className="text-tekst">{l.bil.merke} {l.bil.modell}</strong> ({l.bil.regnr})
            {l.entry && (
              <>
                {" "}
                · {KATEGORI_NAVN[l.entry.kategori]} {dato(l.entry.dato)}, {kr(l.entry.belop)}
              </>
            )}
            {l.lenke.dokumenttype && <> · {DOKUMENTTYPE_NAVN[l.lenke.dokumenttype]}</>}
          </p>
          <LastOppSkjema token={token} dokumenttype={l.lenke.dokumenttype} />
          <p className="mt-4 text-xs muted">
            Lenken gjelder til {new Intl.DateTimeFormat("nb-NO", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Oslo" }).format(l.lenke.utloper)}.
          </p>
        </>
      )}
    </main>
  );
}
