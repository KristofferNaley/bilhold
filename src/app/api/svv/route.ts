import { hentBruker } from "@/lib/auth";
import { slaaOppRegnr } from "@/lib/svv/client";
import { feilmelding } from "@/lib/svv/errors";

/** Oppslag for "Hent fra Statens vegvesen" i bilskjemaet. Returnerer bare uttrekket, aldri nøkkelen. */
export async function POST(req: Request) {
  if (!(await hentBruker())) return Response.json({ ok: false, melding: "Ikke innlogget" }, { status: 401 });

  let regnr = "";
  try {
    regnr = String(((await req.json()) as { regnr?: unknown }).regnr ?? "");
  } catch {
    return Response.json({ ok: false, melding: "Ugyldig forespørsel" }, { status: 400 });
  }

  const r = await slaaOppRegnr(regnr);
  if (!r.ok) return Response.json({ ok: false, kode: r.feil.kode, melding: feilmelding(r.feil) });
  return Response.json({ ok: true, regnr: r.regnr, uttrekk: r.uttrekk });
}
