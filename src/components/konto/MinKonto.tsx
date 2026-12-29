"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { gjenopprettBilAction, kobleFra } from "@/app/(app)/konto/actions";
import { loggUt } from "@/app/login/actions";
import { BekreftKnapp } from "@/components/knapper";
import type { KontoData } from "@/lib/konto";
import { tid } from "@/lib/tid";
import { KmVarsel } from "./KmVarsel";
import { AAPNE_KONTO } from "./KontoKnapp";
import { FristSkjema, PassordSkjema, ProfilSkjema } from "./Skjemaer";

const Del = ({ tittel, children }: { tittel: string; children: React.ReactNode }) => (
  <section className="space-y-3 border-t border-kant pt-4">
    <h3 className="font-semibold">{tittel}</h3>
    {children}
  </section>
);

/** Innebygd <dialog> med showModal: Esc lukker, resten av siden er utilgjengelig, og fokus går tilbake etterpå. */
export function MinKonto({ data }: { data: KontoData }) {
  const ref = useRef<HTMLDialogElement>(null);
  const sti = usePathname();

  useEffect(() => {
    const aapne = () => {
      if (!ref.current?.open) ref.current?.showModal();
    };
    window.addEventListener(AAPNE_KONTO, aapne);
    return () => window.removeEventListener(AAPNE_KONTO, aapne);
  }, []);

  // /?konto=1 åpner modalen (bl.a. fra gamle lenker til /innstillinger)
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("konto")) return;
    url.searchParams.delete("konto");
    window.history.replaceState(null, "", url);
    window.dispatchEvent(new Event(AAPNE_KONTO));
  }, [sti]);

  // Følger man en lenke, skal dialogen ikke bli stående over den nye siden
  useEffect(() => () => ref.current?.close(), [sti]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="min-konto-tittel"
      className="m-auto h-dvh max-h-dvh w-screen max-w-none overflow-y-auto bg-flate p-0 text-tekst backdrop:bg-black/60 sm:h-auto sm:max-h-[90dvh] sm:w-full sm:max-w-lg sm:rounded-2xl sm:border sm:border-kant"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-kant bg-flate px-5 py-3">
        <h2 id="min-konto-tittel" className="text-xl font-semibold">
          Min konto
        </h2>
        <button type="button" aria-label="Lukk" className="btn h-11 w-11 !p-0 text-xl" onClick={() => ref.current?.close()}>
          ×
        </button>
      </div>
      <div className="space-y-5 px-5 py-4">
        <section className="space-y-3">
          <h3 className="font-semibold">Profil</h3>
          {data.epost === "admin" && (
            <p className="rounded-lg bg-advarsel-flate p-2 text-sm text-advarsel">Du logger inn med «admin». Sett en ekte e-postadresse og ditt navn her.</p>
          )}
          <ProfilSkjema navn={data.navn} epost={data.epost} />
        </section>

        <Del tittel="Varsler">
          <p className="text-sm text-dempet">Garasjen viser EU-kontroll, service og påminnelser når fristen er nærmere enn dette.</p>
          <FristSkjema dager={data.fristDager} />
          <KmVarsel />
        </Del>

        <Del tittel="Passord">
          <PassordSkjema />
        </Del>

        <Del tittel="Claude (MCP)">
          <p className="text-sm">
            Legg til Bilhold som egendefinert connector i claude.ai (<strong>Innstillinger → Connectors</strong>) med adressen under. Claude ser bare dine biler.
          </p>
          <code className="block overflow-x-auto rounded-lg bg-kant px-3 py-2 text-sm">{data.mcpAdresse}</code>
          {data.tilkoblinger.length === 0 ? (
            <p className="text-sm muted">Ingen er koblet til.</p>
          ) : (
            <ul className="divide-y divide-kant">
              {data.tilkoblinger.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <div className="font-medium">{k.navn}</div>
                    <div className="text-xs muted">
                      Koblet til {tid(k.opprettet)} · sist brukt {tid(k.sistBrukt)}
                    </div>
                  </div>
                  <form action={kobleFra}>
                    <input type="hidden" name="id" value={k.id} />
                    <BekreftKnapp sporsmal={`Koble fra ${k.navn}? Claude mister tilgangen med en gang.`}>Koble fra</BekreftKnapp>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Del>

        {data.slettedeBiler.length > 0 && (
          <Del tittel="Nylig slettede biler">
            <p className="text-sm text-dempet">Kan gjenopprettes i {data.slettetDager} dager. Deretter fjernes bilen og alt som hører til for godt.</p>
            <ul className="divide-y divide-kant text-sm">
              {data.slettedeBiler.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {b.merke} {b.modell} <span className="font-mono text-dempet">{b.regnr}</span>
                    {b.slettet && <span className="text-dempet"> · slettet {tid(b.slettet)}</span>}
                  </span>
                  <form action={gjenopprettBilAction}>
                    <input type="hidden" name="id" value={b.id} />
                    <button className="lenke min-h-11">Gjenopprett</button>
                  </form>
                </li>
              ))}
            </ul>
          </Del>
        )}

        <Del tittel="Dine data">
          <p className="text-sm muted">Last ned bilene, oppføringene og filene dine som en zip-fil.</p>
          <a href="/api/eksport" className="btn" download>
            Last ned mine data
          </a>
        </Del>

        <div className="flex items-center justify-between gap-3 border-t border-kant pt-4">
          <form action={loggUt}>
            <button className="btn">Logg ut</button>
          </form>
          {/* AGPL: brukere av en installasjon skal kunne få kildekoden */}
          <a href="https://github.com/KristofferNaley/bilhold" target="_blank" rel="noreferrer" className="text-xs muted underline">
            Kildekode (AGPL-3.0)
          </a>
        </div>
      </div>
    </dialog>
  );
}
