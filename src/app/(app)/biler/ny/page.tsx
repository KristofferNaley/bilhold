import { harSvvNokkel } from "@/lib/svv/nokkel";
import { Tilbake } from "@/components/ui";
import { BilSkjema, TOM_BIL } from "../BilSkjema";

export const metadata = { title: "Ny bil – Bilhold" };

export const dynamic = "force-dynamic";

export default async function NyBil() {
  return (
    <div className="mx-auto max-w-2xl">
      <Tilbake href="/">Garasjen</Tilbake>
      <h1 className="mb-4 text-2xl font-semibold">Ny bil</h1>
      <BilSkjema
        svvAktiv={await harSvvNokkel()}
        start={TOM_BIL}
      />
    </div>
  );
}
