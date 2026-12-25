import { redirect } from "next/navigation";
import { erInnlogget } from "@/lib/auth";
import { trengerOppsett } from "@/lib/oppsett";
import { Ordmerke } from "@/components/Logo";
import { LoginSkjema } from "./LoginSkjema";

export const metadata = { title: "Logg inn – Bilhold" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ neste?: string }> }) {
  const { neste } = await searchParams;
  if (await trengerOppsett()) redirect("/oppsett");
  if (await erInnlogget()) redirect(trygg(neste));
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
      <h1 className="mb-6">
        <Ordmerke />
      </h1>
      <LoginSkjema neste={trygg(neste)} />
    </main>
  );
}

/** Bare interne stier, aldri åpne redirects. */
function trygg(neste: string | undefined): string {
  return neste && neste.startsWith("/") && !neste.startsWith("//") ? neste : "/";
}
