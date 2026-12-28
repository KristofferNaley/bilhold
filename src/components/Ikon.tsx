import type { Kategori } from "@/lib/kategorier";

/** Linjeikoner (24×24, strek). Dekorative: skjules for skjermlesere, så knappen/lenken må ha egen tekst. */
const STIER = {
  garasje: <path d="M3 11l9-7 9 7v9H3z" />,
  bilpark: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
  kostnader: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  dokumenter: <path d="M6 3h9l4 4v14H6z" />,
  paaminnelser: <path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4" />,
  innstillinger: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" />
    </>
  ),
  bil: (
    <>
      <path d="M5 17h14v-5l-2-5H7l-2 5z" />
      <circle cx="8" cy="17" r="1.5" />
      <circle cx="16" cy="17" r="1.5" />
    </>
  ),
  pluss: <path d="M12 5v14M5 12h14" />,
  mer: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
    </>
  ),
  utlogging: <path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9" />,
  kamera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  bilde: <path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01" />,
  vedlegg: <path d="M21 12l-8.5 8.5a5 5 0 01-7-7L14 5a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L15 8" />,
  // Kategorier
  k_service: <path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z" />,
  k_reparasjon: <path d="M5 19l8-8M15 4l5 5-3 3-5-5zM9 8L5 4" />,
  k_dekk: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
    </>
  ),
  k_eu_kontroll: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12l3 3 5-6" />
    </>
  ),
  k_forsikring: <path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" />,
  k_aarsavgift: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  k_drivstoff: <path d="M5 20V5a1 1 0 011-1h7a1 1 0 011 1v15M3 20h13M8 7.5h3v3H8zM14 12h1.5a1.5 1.5 0 011.5 1.5V16a1.5 1.5 0 003 0V9l-3-3" />,
  k_lading: <path d="M13 3L5 14h6l-1 7 8-11h-6z" />,
  k_garasjeleie: <path d="M3 20V10l9-6 9 6v10M7 20v-8h10v8M7 16h10" />,
  k_abonnement: <path d="M17 3l4 4-4 4M21 7H7a4 4 0 00-4 4v1M7 21l-4-4 4-4M3 17h14a4 4 0 004-4v-1" />,
  k_bompenger: <path d="M4 20L8 4M20 20L16 4M12 5v3M12 11v3M12 17v3" />,
  k_parkering: <path d="M5 3h14v18H5zM10 17V7h3a3 3 0 010 6h-3" />,
  k_tilbehor: <path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" />,
  k_annet: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
} as const;

export type IkonNavn = keyof typeof STIER;

export function Ikon({ navn, storrelse = 18, className }: { navn: IkonNavn; storrelse?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width={storrelse}
      height={storrelse}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {STIER[navn]}
    </svg>
  );
}

/** Ikon for en kategori. Alle kategorier må ha en `k_`-sti over, ellers feiler typesjekken. */
export function KategoriIkon({ kategori, storrelse = 20, className }: { kategori: Kategori; storrelse?: number; className?: string }) {
  return <Ikon navn={`k_${kategori}`} storrelse={storrelse} className={className} />;
}
