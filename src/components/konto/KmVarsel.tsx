"use client";
import { useEffect, useState } from "react";
import { kmVarselStatus, slaaAvKmVarsel, slaaPaaKmVarsel } from "@/app/(app)/konto/actions";
import { AAPNE_KONTO } from "./KontoKnapp";

type Status = "laster" | "mangler" | "hjemskjerm" | "blokkert" | "av" | "paa";

const abonnementet = async () => (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription() ?? null;

/** Bryter for månedlig km-varsel på denne enheten. */
export function KmVarsel() {
  const [status, setStatus] = useState<Status>("laster");
  const [nokkel, setNokkel] = useState("");
  const [venter, setVenter] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);

  // Sjekkes når kontoen åpnes, ikke på hver sidevisning
  useEffect(() => {
    const sjekk = async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // På iPhone og iPad finnes push bare når appen er åpnet fra Hjem-skjermen
        const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        return setStatus(ios ? "hjemskjerm" : "mangler");
      }
      try {
        const s = await kmVarselStatus((await abonnementet())?.endpoint ?? null);
        setNokkel(s.nokkel);
        setStatus(Notification.permission === "denied" ? "blokkert" : s.paa && Notification.permission === "granted" ? "paa" : "av");
      } catch {
        setStatus("mangler");
      }
    };
    window.addEventListener(AAPNE_KONTO, sjekk);
    return () => window.removeEventListener(AAPNE_KONTO, sjekk);
  }, []);

  const kjor = (f: () => Promise<void>) => async () => {
    setFeil(null);
    setVenter(true);
    try {
      await f();
    } catch {
      setFeil("Det gikk ikke. Prøv igjen.");
    } finally {
      setVenter(false);
    }
  };
  const slaaPaa = kjor(async () => {
    // Må komme først: iPhone godtar bare spørsmålet rett etter et trykk
    if ((await Notification.requestPermission()) !== "granted") return setStatus(Notification.permission === "denied" ? "blokkert" : "av");
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    const reg = await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe(); // kan høre til et gammelt nøkkelpar
    const abonnement = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: nokkel });
    const r = await slaaPaaKmVarsel(abonnement.toJSON());
    if (r.feil) {
      await abonnement.unsubscribe();
      return setFeil(r.feil);
    }
    setStatus("paa");
  });
  const slaaAv = kjor(async () => {
    const a = await abonnementet();
    if (a) {
      await slaaAvKmVarsel(a.endpoint);
      await a.unsubscribe();
    }
    setStatus("av");
  });

  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium">Månedlig varsel om km-stand</h4>
      <p className="text-sm text-dempet">Kommer den 1. hver måned kl. 9 på denne enheten, hvis km-standen ikke alt er lagt inn.</p>
      {status === "av" && <button type="button" className="btn" disabled={venter} onClick={slaaPaa}>{venter ? "Slår på …" : "Slå på varsel"}</button>}
      {status === "paa" && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-ok">På for denne enheten.</span>
          <button type="button" className="btn" disabled={venter} onClick={slaaAv}>{venter ? "Slår av …" : "Slå av"}</button>
        </div>
      )}
      {status === "hjemskjerm" && <p className="text-sm">På iPhone og iPad må du først legge Bilhold på Hjem-skjermen (Del → Legg til på Hjem-skjerm), og så åpne den derfra.</p>}
      {status === "blokkert" && <p className="text-sm">Varsler fra Bilhold er blokkert. Tillat dem i innstillingene til nettleseren eller telefonen, og åpne dette vinduet på nytt.</p>}
      {status === "mangler" && <p className="text-sm">Denne nettleseren støtter ikke varsler. De krever også HTTPS.</p>}
      <p role="status" className="text-sm text-feil empty:hidden">{feil}</p>
    </div>
  );
}
