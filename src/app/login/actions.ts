"use server";
import { redirect } from "next/navigation";
import { avsluttSession, sjekkInnlogging, startSession } from "@/lib/auth";

export async function loggInn(_prev: unknown, form: FormData): Promise<{ feil: string; epost: string } | null> {
  const epost = String(form.get("epost") ?? "");
  const passord = String(form.get("passord") ?? "");
  const neste = String(form.get("neste") ?? "/");
  const r = await sjekkInnlogging(epost, passord);
  if ("feil" in r) return { feil: r.feil, epost };
  await startSession(r);
  redirect(neste.startsWith("/") && !neste.startsWith("//") ? neste : "/");
}

export async function loggUt(): Promise<void> {
  await avsluttSession();
  redirect("/login");
}
