import Link from "next/link";
import { Ikon, type IkonNavn } from "@/components/Ikon";
import { KontoKnapp } from "@/components/konto/KontoKnapp";
import { krevBruker } from "@/lib/auth";
import { bilerTilMeny } from "@/lib/data";

export const dynamic = "force-dynamic";

/** «Mer» i bunnmenyen på mobil: det som ikke får plass i menyen. */
export default async function Mer() {
  const bruker = await krevBruker();
  const biler = await bilerTilMeny(bruker.id);
  const lenke = (href: string, tekst: string, ikon: IkonNavn, hint?: string) => (
    <li key={href}>
      <Link href={href} className="flex min-h-12 items-center gap-3 rounded-xl border border-kant bg-flate px-4 py-3">
        <Ikon navn={ikon} />
        <span className="flex-1">{tekst}</span>
        {hint && <span className="text-xs text-dempet">{hint}</span>}
      </Link>
    </li>
  );
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Mer</h1>
      <ul className="space-y-2">
        {lenke("/registrer", "Registrer km og utgifter", "pluss")}
        {lenke("/sammenligning", "Sammenlign biler", "bilpark")}
        {lenke("/kostnader/faste", "Faste kostnader", "kostnader")}
        {bruker.erAdmin && lenke("/admin", "Admin", "innstillinger")}
        <li>
          <KontoKnapp className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-kant bg-flate px-4 py-3 text-left">
            <Ikon navn="mer" />
            <span className="flex-1">Min konto</span>
          </KontoKnapp>
        </li>
      </ul>
      {biler.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-dempet uppercase">Bilparken</h2>
          <ul className="space-y-2">
            {biler.map((b) => lenke(`/biler/${b.id}`, `${b.merke} ${b.modell}`, "bil", b.erAktivBil ? "Aktiv" : b.aktiv ? undefined : "Tidligere"))}
          </ul>
        </section>
      )}
    </div>
  );
}
