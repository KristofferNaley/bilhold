import Link from "next/link";
import { Logo } from "@/components/Logo";
import { KontoKnapp } from "@/components/konto/KontoKnapp";
import { MinKonto } from "@/components/konto/MinKonto";
import { krevAdmin } from "@/lib/auth";
import { hentKontoData } from "@/lib/konto";
import { AdminMeny } from "./AdminMeny";

export const dynamic = "force-dynamic";

/** Rammen rundt /admin. Hver side sjekker krevAdmin() selv også: layouten kjøres ikke på nytt ved navigering. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const bruker = await krevAdmin();
  const konto = await hentKontoData(bruker);
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sidemeny sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-5 border-r border-kant bg-sidebar px-3.5 py-5 lg:flex">
        <Link href="/" className="flex min-h-10 items-center px-3 text-sm text-dempet hover:text-tekst">
          ← Tilbake til garasjen
        </Link>
        <div className="tall flex items-center gap-2 px-3 text-xl">
          <span className="text-accent">
            <Logo />
          </span>
          Bilhold <span className="text-accent-lenke">Admin</span>
        </div>
        <AdminMeny />
        <div className="mt-auto border-t border-kant pt-3">
          <KontoKnapp className="min-h-12 w-full rounded-lg border border-kant px-3 py-1.5 text-left hover:bg-kant/60">
            <span className="block truncate text-sm font-semibold">{bruker.navn}</span>
            <span className="block text-xs text-dempet">Min konto</span>
          </KontoKnapp>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sidemeny flex items-center justify-between gap-2 border-b border-kant bg-sidebar px-4 py-2 lg:hidden">
          <Link href="/" className="flex min-h-11 items-center text-sm text-dempet">
            ← Garasjen
          </Link>
          <span className="tall">
            Bilhold <span className="text-accent-lenke">Admin</span>
          </span>
          <KontoKnapp className="min-h-11 rounded-md px-2 text-sm text-dempet">Min konto</KontoKnapp>
        </header>
        <main className="mx-auto max-w-4xl space-y-6 px-4 pt-5 pb-28 lg:px-10 lg:pt-8 lg:pb-12">{children}</main>
      </div>
      <AdminMeny mobil />
      <MinKonto data={konto} />
    </div>
  );
}
