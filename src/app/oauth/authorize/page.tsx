import { hentBruker } from "@/lib/auth";
import { OAuthFeil, validerAutorisasjon } from "@/lib/oauth";
import { GodkjennSkjema } from "./GodkjennSkjema";

export const metadata = { title: "Koble til Bilhold" };
export const dynamic = "force-dynamic";

const PARAMS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;

export default async function Autoriser({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const p: Record<string, string | undefined> = {};
  for (const k of PARAMS) {
    const v = sp[k];
    p[k] = Array.isArray(v) ? v[0] : v;
  }

  let feil: string | null = null;
  let a: Awaited<ReturnType<typeof validerAutorisasjon>> | null = null;
  try {
    a = await validerAutorisasjon(p);
  } catch (e) {
    if (!(e instanceof OAuthFeil)) throw e;
    feil = e.message;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6">
      <h1 className="mb-1 text-2xl font-semibold">Koble til Bilhold</h1>
      {feil || !a ? (
        <p className="mt-4 rounded-lg border border-feil/40 bg-feil-flate p-3 text-sm text-feil">
          {feil}
        </p>
      ) : (
        <>
          <p className="mb-4 muted">
            <strong className="text-tekst">{a.klientNavn}</strong> ber om tilgang til bilene dine i Bilhold.
          </p>
          <div className="card mb-4 space-y-2 text-sm">
            <p className="font-medium">Tilgangen gir lov til å:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>lese biler, økonomi, loggbok, km-stand og påminnelser</li>
              <li>legge inn nye oppføringer, km-stand, verdivurderinger, påminnelser og biler</li>
            </ul>
            <p className="muted">Ingenting kan endres eller slettes via denne tilkoblingen.</p>
            <p className="border-t border-kant pt-2 text-xs muted">
              Sendes tilbake til <span className="font-mono">{new URL(a.redirectUri).host}</span>. Du kan koble fra når som helst under
              Min konto.
            </p>
          </div>
          <GodkjennSkjema params={p} innlogget={(await hentBruker())?.navn ?? null} />
        </>
      )}
    </main>
  );
}
