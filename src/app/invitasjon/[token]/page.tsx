import Link from "next/link";
import { gyldigInvitasjon } from "@/lib/brukere";
import { hentBruker } from "@/lib/auth";
import { RegistrerSkjema } from "./RegistrerSkjema";

export const metadata = { title: "Bli med i Bilhold" };
export const dynamic = "force-dynamic";

export default async function Invitasjon({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [inv, innlogget] = await Promise.all([gyldigInvitasjon(token), hentBruker()]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
      <h1 className="mb-2 text-2xl font-semibold">Bli med i Bilhold</h1>
      {!inv ? (
        <p className="rounded-lg border border-feil/40 bg-feil-flate p-3 text-sm text-feil">
          Invitasjonen er ugyldig, utløpt eller allerede brukt. Be om en ny lenke.
        </p>
      ) : innlogget ? (
        <p className="text-sm">
          Du er allerede logget inn som {innlogget.navn}.{" "}
          <Link href="/" className="lenke">
            Gå til Garasjen
          </Link>
          , eller logg ut først for å lage en ny bruker.
        </p>
      ) : (
        <>
          <p className="mb-4 text-sm muted">
            Lag din egen bruker. Bilene du legger inn er bare synlige for deg.
          </p>
          <RegistrerSkjema token={token} />
        </>
      )}
    </main>
  );
}
