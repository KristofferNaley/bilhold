import Link from "next/link";
import { krevBruker } from "@/lib/auth";
import { bilerTilMeny } from "@/lib/data";
import { Hurtigknapp } from "@/components/Hurtigknapp";
import { Logo } from "@/components/Logo";
import { KontoKnapp } from "@/components/konto/KontoKnapp";
import { MinKonto } from "@/components/konto/MinKonto";
import { hentKontoData } from "@/lib/konto";
import { Bunnmeny, Sidemeny } from "@/components/Navigasjon";

function initialer(navn: string) {
  return navn
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((d) => d[0]!.toUpperCase())
    .join("");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const bruker = await krevBruker();
  const [biler, konto] = await Promise.all([bilerTilMeny(bruker.id), hentKontoData(bruker)]);
  const forsteBilId = biler.find((b) => b.aktiv)?.id ?? biler[0]?.id ?? null;
  return (
    <div className="min-h-dvh lg:flex">
      <Sidemeny
        biler={biler}
        erAdmin={bruker.erAdmin}
        bunn={
          <KontoKnapp className="flex min-h-12 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-kant/60">
            <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-kant-sterk text-xs font-semibold">
              {initialer(bruker.navn)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{bruker.navn}</span>
              <span className="block text-[11px] text-dempet">Min konto</span>
            </span>
          </KontoKnapp>
        }
      />
      <div className="min-w-0 flex-1">
        <header className="sidemeny flex items-center justify-between border-b border-kant bg-sidebar px-4 py-2.5 lg:hidden print:hidden">
          <Link href="/" className="tall flex items-center gap-2 text-lg">
            <span className="text-accent">
              <Logo />
            </span>
            Bilhold
          </Link>
          <KontoKnapp label="Min konto" className="flex h-11 w-11 items-center justify-center rounded-full bg-kant-sterk text-xs font-semibold">
            {initialer(bruker.navn)}
          </KontoKnapp>
        </header>
        <main className="mx-auto max-w-[1200px] px-4 pt-5 pb-28 lg:px-10 lg:pt-8 lg:pb-12">{children}</main>
      </div>
      <Bunnmeny forsteBilId={forsteBilId} />
      <Hurtigknapp />
      <MinKonto data={konto} />
    </div>
  );
}
