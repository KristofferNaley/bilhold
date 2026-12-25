"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Send } from "@/components/Skjema";
import type { SkjemaState } from "@/components/Skjema";
import { avsluttBil } from "./modal-actions";

export interface SalgData {
  id: number;
  type: "solgt" | "vraket";
  navn: string;
  idag: string;
  naaKm: number | null;
  kjopspris: number | null; // kroner
  kjopsdato: string | null;
}

/** Enkel dialog for å selge eller vrake. Bruker innebygd <dialog>, så Esc, fokusfelle og bakgrunn følger med. */
export function SalgModal({ bil }: { bil: SalgData }) {
  const router = useRouter();
  const sti = usePathname();
  const params = useSearchParams();
  const ref = useRef<HTMLDialogElement>(null);
  const [pris, setPris] = useState("");
  const solgt = bil.type === "solgt";
  const lukk = () => {
    const p = new URLSearchParams(params.toString());
    p.delete("avslutt");
    router.replace(p.size ? `${sti}?${p}` : sti, { scroll: false });
  };
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [state, action] = useActionState(async (_p: SkjemaState, fd: FormData) => {
    const r = await avsluttBil(null, fd);
    if (r?.ok) {
      lukk();
      router.refresh();
    }
    return r;
  }, null);
  const prisTall = Number(pris.replace(/\s/g, "").replace(",", "."));
  const differanse = solgt && pris !== "" && Number.isFinite(prisTall) && bil.kjopspris != null ? prisTall - bil.kjopspris : null;
  return (
    <dialog
      ref={ref}
      onClose={lukk}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-labelledby="salg-tittel"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-kant bg-flate p-0 text-tekst backdrop:bg-black/60"
    >
      <form action={action} className="space-y-4 p-5">
        <input type="hidden" name="id" value={bil.id} />
        <input type="hidden" name="type" value={bil.type} />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="salg-tittel" className="text-lg font-semibold">{solgt ? "Selg" : "Vrak"} {bil.navn}</h2>
            <p className="text-sm text-dempet">
              {solgt ? "Bilen flyttes til Tidligere biler. Alt som er registrert beholdes." : "Bilen flyttes til Tidligere biler med status Vraket. Alt som er registrert beholdes."} Du kan angre fra bilsiden.
            </p>
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Lukk" className="-m-1 rounded p-2 text-dempet hover:text-tekst">×</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="s-dato">{solgt ? "Salgsdato" : "Vrakdato"}</label>
            <input id="s-dato" name="dato" type="date" defaultValue={bil.idag} min={bil.kjopsdato ?? undefined} required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="s-km">Km-stand <span className="font-normal text-dempet">(valgfritt)</span></label>
            <input id="s-km" name="km" inputMode="numeric" defaultValue={bil.naaKm ?? ""} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="s-pris">{solgt ? "Salgspris (kr)" : "Vrakpant (kr)"}</label>
            <input id="s-pris" name="pris" inputMode="decimal" value={pris} onChange={(e) => setPris(e.target.value)} required={solgt} className="input" />
          </div>
          {solgt && (
            <div>
              <label className="label" htmlFor="s-kjoper">Solgt til <span className="font-normal text-dempet">(valgfritt)</span></label>
              <input id="s-kjoper" name="kjoper" className="input" />
            </div>
          )}
        </div>
        {differanse != null && (
          <p className="rounded-lg bg-kant/50 px-3 py-2 text-sm">
            Kjøpt for {bil.kjopspris!.toLocaleString("nb-NO")} kr · solgt for {prisTall.toLocaleString("nb-NO")} kr →{" "}
            <strong>{differanse >= 0 ? "+" : "−"}{Math.abs(differanse).toLocaleString("nb-NO")} kr</strong> i prisforskjell
          </p>
        )}
        {state?.feil && <p role="alert" className="rounded-lg border border-feil/40 bg-feil-flate px-3 py-2 text-sm text-feil">{state.feil}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Avbryt</button>
          <Send className="btn-primary">{solgt ? "Marker som solgt" : "Marker som vraket"}</Send>
        </div>
      </form>
    </dialog>
  );
}
