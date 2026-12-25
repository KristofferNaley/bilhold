import { redirect } from "next/navigation";
import { trengerOppsett } from "@/lib/oppsett";
import { OppsettSkjema } from "./OppsettSkjema";

export const metadata = { title: "Førstegangsoppsett – Bilhold" };
export const dynamic = "force-dynamic";

export default async function Oppsett() {
  if (!(await trengerOppsett())) redirect("/login");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
      <h1 className="mb-2 text-2xl font-semibold">Velkommen til Bilhold</h1>
      <p className="mb-6 text-sm muted">
        Opprett administratoren for denne installasjonen. Koden finner du med <code>docker compose logs app</code>.
      </p>
      <OppsettSkjema />
    </main>
  );
}
