import Link from "next/link";
import { notFound } from "next/navigation";
import { krevBruker } from "@/lib/auth";
import { hentBil } from "@/lib/data";
import { iDag } from "@/lib/dato";
import { byggHistorikk } from "@/lib/historikk";
import { DOKUMENTTYPE_NAVN, KATEGORI_NAVN, dato, datoMedPresisjon, km, kr } from "@/lib/format";
import { PrintKnapp } from "./PrintKnapp";

export const dynamic = "force-dynamic";
export const metadata = { title: "Historikk – Bilhold" };

/**
 * Utskriftsvennlig historikk for én bil: bilinfo med bilde og alle hendelser og dokumenter (service, EU-kontroll, reparasjoner …).
 * Lagres som PDF via utskrift. ?belop=0 skjuler beløp (f.eks. til en kjøper). Løpende kostnader tas ikke med.
 */
export default async function Historikk({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const bruker = await krevBruker();
  const d = await hentBil(id, bruker.id, iDag());
  if (!d) notFound();
  const sp = await searchParams;
  const medBelop = sp.belop !== "0";
  const { bil } = d;
  const { grupper, ovrige } = byggHistorikk(d.entries, d.vedlegg);
  const dokNavn = (x: (typeof d.vedlegg)[number]) => x.tittel ?? (x.dokumenttype ? DOKUMENTTYPE_NAVN[x.dokumenttype] : x.originalnavn);
  const avl = [...d.avlesninger].sort((a, b) => (a.dato < b.dato ? -1 : 1));
  const info: [string, string | null][] = [
    ["Registreringsnummer", bil.regnr],
    ["Understellsnummer (VIN)", bil.vin],
    ["Merke og modell", `${bil.merke} ${bil.modell}`],
    ["Årsmodell", bil.aarsmodell ? String(bil.aarsmodell) : null],
    ["Drivstoff", bil.drivstofftype],
    ["Km-stand nå", d.okonomi.naaKm != null ? km(d.okonomi.naaKm) : null],
    ["Neste EU-kontroll", bil.euFrist ? dato(bil.euFrist) : null],
    ["Kjøpt", bil.kjopsdato ? `${dato(bil.kjopsdato)}${bil.startKm != null ? ` · ${km(bil.startKm)}` : ""}` : null],
    ["Solgt/avsluttet", bil.salgsdato ? `${dato(bil.salgsdato)}${bil.sluttKm != null ? ` · ${km(bil.sluttKm)}` : ""} (${bil.avslutning === "vraket" ? "vraket" : "solgt"})` : null],
    ["Serviceavtale", bil.serviceavtale],
    ["Tidligere skader", bil.tidligereSkader],
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-6 print:max-w-none print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/biler/${bil.id}`} className="text-sm text-dempet hover:underline">← Tilbake til bilen</Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={medBelop ? `/biler/${bil.id}/historikk?belop=0` : `/biler/${bil.id}/historikk`} className="btn">
            {medBelop ? "Skjul beløp" : "Vis beløp"}
          </Link>
          <PrintKnapp />
        </div>
      </div>

      <header className="flex gap-4 border-b border-kant pb-4">
        {bil.hovedbildeId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/filer/${bil.hovedbildeId}?thumb=1`}
            alt=""
            className="aspect-[4/3] w-48 shrink-0 rounded-lg object-cover print:w-44"
            style={{ objectPosition: `${bil.hovedbildeFokusX}% ${bil.hovedbildeFokusY}%` }}
          />
        )}
        <div className="min-w-0">
          <p className="text-xs tracking-wider text-dempet uppercase">Historikk</p>
          <h1 className="text-2xl font-bold">{bil.merke} {bil.modell}</h1>
          <p className="font-mono tracking-wider">{bil.regnr}</p>
          <p className="mt-1 text-xs text-dempet">Utarbeidet {dato(iDag())} fra Bilhold</p>
        </div>
      </header>

      <section aria-label="Bilinfo">
        <h2 className="mb-2 text-lg font-semibold">Bilinfo</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          {info.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-dempet">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {grupper.map((g) => (
        <section key={g.navn} aria-label={g.navn} className="break-inside-avoid-page">
          <h2 className="mb-2 text-lg font-semibold">{g.navn} <span className="text-sm font-normal text-dempet">({g.rader.length})</span></h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-kant text-left text-xs text-dempet">
                <th className="py-1.5 pr-3 font-medium">Dato</th>
                <th className="py-1.5 pr-3 font-medium">Km</th>
                <th className="py-1.5 pr-3 font-medium">Hva og hvor</th>
                {medBelop && <th className="py-1.5 text-right font-medium">Beløp</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-kant">
              {g.rader.map((r) => {
                const e = r.entry;
                const kmStand = e?.km ?? r.dokumenter.find((x) => x.km != null)?.km;
                const hvor = e?.verksted ?? r.dokumenter.find((x) => x.leverandor)?.leverandor;
                const hva = e ? e.notat : dokNavn(r.dokumenter[0]!);
                return (
                  <tr key={e ? `e${e.id}` : `d${r.dokumenter[0]!.id}`} className="break-inside-avoid align-top">
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      {e ? datoMedPresisjon(e.dato, e.datoPresisjon) : r.dokumenter[0]!.dokumentDato ? dato(r.dokumenter[0]!.dokumentDato) : "–"}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">{kmStand != null ? km(kmStand) : "–"}</td>
                    <td className="py-1.5 pr-3">
                      {e && g.kategorier.length > 1 && <span className="font-medium">{KATEGORI_NAVN[e.kategori]}. </span>}
                      {hva}
                      {hvor && <span className="text-dempet">{hva ? " · " : ""}{hvor}</span>}
                      {!hva && !hvor && <span className="text-dempet">–</span>}
                      {r.dokumenter.length > 0 && <span className="text-xs text-dempet"> · {e ? `${r.dokumenter.length} vedlegg` : "dokumentert"}</span>}
                    </td>
                    {medBelop && <td className="py-1.5 text-right whitespace-nowrap tabular-nums">{e ? kr(e.belop) : "–"}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {ovrige.length > 0 && (
        <section aria-label="Annen dokumentasjon" className="break-inside-avoid-page">
          <h2 className="mb-2 text-lg font-semibold">Annen dokumentasjon</h2>
          <ul className="divide-y divide-kant text-sm">
            {ovrige.map((x) => (
              <li key={x.id} className="py-1.5">
                {[x.dokumentDato ? dato(x.dokumentDato) : null, dokNavn(x), x.leverandor, x.km != null ? km(x.km) : null].filter(Boolean).join(" · ")}
              </li>
            ))}
          </ul>
        </section>
      )}
      {grupper.length === 0 && ovrige.length === 0 && <p className="text-sm text-dempet">Ingen hendelser er registrert.</p>}

      {avl.length > 0 && (
        <section aria-label="Km-avlesninger" className="break-inside-avoid-page">
          <h2 className="mb-2 text-lg font-semibold">Km-avlesninger</h2>
          <p className="text-sm">
            {avl.length} avlesninger fra {dato(avl[0]!.dato)} ({km(avl[0]!.km)}) til {dato(avl.at(-1)!.dato)} ({km(avl.at(-1)!.km)}).
          </p>
        </section>
      )}
    </div>
  );
}
