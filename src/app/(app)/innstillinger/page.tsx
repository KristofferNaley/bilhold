import { redirect } from "next/navigation";
import { krevBruker } from "@/lib/auth";

/** Innstillingene er delt i «Min konto» (modal) og /admin. Gamle lenker sendes til kontoen. */
export default async function Innstillinger() {
  await krevBruker();
  redirect("/?konto=1");
}
