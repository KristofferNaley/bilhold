"use client";
import { Ikon } from "./Ikon";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { lastOpp } from "@/lib/opplasting-klient";

/**
 * Bilens hovedbilde (vises i Garasjen og øverst på bilsiden). Trykk på bildet for å laste opp et nytt.
 * På mobil kan man velge kamera eller bildebibliotek.
 */
export function HovedbildeVelger({
  vehicleId,
  attachmentId,
  alt,
  className = "",
}: {
  vehicleId: number;
  attachmentId: number | null;
  alt: string;
  className?: string;
}) {
  const router = useRouter();
  const [feil, setFeil] = useState<string | null>(null);
  const [laster, setLaster] = useState(false);
  const [, startTransition] = useTransition();
  const pending = laster;

  async function velg(fil: File) {
    setFeil(null);
    setLaster(true);
    const r = await lastOpp([fil], { vehicleId, formaal: "hovedbilde" });
    setLaster(false);
    if (!r.ok) setFeil(r.feil ?? "Opplastingen feilet.");
    else startTransition(() => router.refresh());
  }

  return (
    <div className={`group relative block overflow-hidden ${className}`}>
      <label className="block h-full w-full cursor-pointer" title={attachmentId ? "Bytt hovedbilde" : "Legg til hovedbilde"}>
        {attachmentId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/filer/${attachmentId}?thumb=1`}
            alt={alt}
            className={`h-full w-full object-cover transition-opacity ${pending ? "opacity-40" : ""}`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-kant text-dempet">
            <span className="text-dempet"><Ikon navn="bil" storrelse={40} /></span>
            <span className="text-sm font-medium text-accent-lenke">{pending ? "Laster opp …" : "Legg til bilde"}</span>
          </div>
        )}
        {attachmentId && (
          <span className="absolute right-2 bottom-2 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur group-hover:bg-black/75">
            {pending ? "Laster opp …" : "Bytt bilde"}
          </span>
        )}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="sr-only"
          disabled={pending}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void velg(f);
          }}
        />
      </label>
      {feil && (
        <p role="alert" className="absolute inset-x-2 top-2 rounded-lg bg-red-600/90 px-2 py-1 text-xs text-white">
          {feil}
        </p>
      )}
    </div>
  );
}
