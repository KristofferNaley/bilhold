import Link from "next/link";

export const BIL_FANER = [
  { id: "oversikt", tekst: "Oversikt" },
  { id: "kostnader", tekst: "Kostnader" },
  { id: "km", tekst: "Kjørelengde" },
  { id: "forsikring", tekst: "Forsikring" },
  { id: "dokumenter", tekst: "Dokumenter" },
  { id: "bilder", tekst: "Bilder" },
] as const;
export type BilFane = (typeof BIL_FANER)[number]["id"];

export const lesBilFane = (v: unknown): BilFane => (BIL_FANER.some((f) => f.id === v) ? (v as BilFane) : "oversikt");

/** Faner styrt av URL (?fane=km), så de kan lenkes og tåler refresh. Vanlige lenker, ingen klient-state. */
export function BilFaner({ bilId, aktiv }: { bilId: number; aktiv: BilFane }) {
  return (
    <nav aria-label="Bilens sider" className="-mx-4 flex gap-1 overflow-x-auto border-b border-kant px-4 lg:mx-0 lg:px-0">
      {BIL_FANER.map((f) => (
        <Link
          key={f.id}
          href={f.id === "oversikt" ? `/biler/${bilId}` : `/biler/${bilId}?fane=${f.id}`}
          scroll={false}
          aria-current={aktiv === f.id ? "page" : undefined}
          className={`-mb-px min-h-11 shrink-0 border-b-2 px-4 py-2.5 text-sm whitespace-nowrap ${
            aktiv === f.id ? "border-accent font-medium text-tekst" : "border-transparent text-dempet hover:text-tekst"
          }`}
        >
          {f.tekst}
        </Link>
      ))}
    </nav>
  );
}
