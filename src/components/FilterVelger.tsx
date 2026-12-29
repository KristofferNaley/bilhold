"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export interface Valg {
  verdi: string;
  tekst: string;
}

/** Bil- og periodevelger som lagrer valget i adressen (?bil=&periode=), så lenker og tilbake-knappen virker. */
export function FilterVelger({ bil, biler, periode, perioder }: { bil: string; biler: Valg[]; periode: string; perioder: Valg[] }) {
  const router = useRouter();
  const sti = usePathname();
  const sp = useSearchParams();
  const sett = (nokkel: string, verdi: string) => {
    const ny = new URLSearchParams(sp.toString());
    ny.set(nokkel, verdi);
    ny.delete("kategori");
    ny.delete("type");
    router.replace(`${sti}?${ny.toString()}`, { scroll: false });
  };
  const klasse = "rounded-lg border border-kant-sterk bg-flate px-2.5 py-2 text-sm text-tekst min-h-10";
  return (
    <div className="flex flex-wrap gap-2.5">
      <label className="flex flex-col gap-1 text-xs text-dempet">
        Bil
        <select value={bil} onChange={(e) => sett("bil", e.target.value)} className={klasse}>
          {biler.map((b) => (
            <option key={b.verdi} value={b.verdi}>
              {b.tekst}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-dempet">
        Periode
        <select value={periode} onChange={(e) => sett("periode", e.target.value)} className={klasse}>
          {perioder.map((p) => (
            <option key={p.verdi} value={p.verdi}>
              {p.tekst}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
