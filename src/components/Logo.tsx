/** Merket i profilen «Servicehefte»: en kvittering med to linjer. Tar fargen fra teksten rundt. */
export function Logo({ storrelse = 28 }: { storrelse?: number }) {
  return (
    <svg width={storrelse} height={storrelse} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d="M10 8h28v32l-7-5-7 5-7-5-7 5z" />
      <path d="M17 18h14M17 25h9" />
    </svg>
  );
}

/** Logo og navn sammen, til innlogging og andre sider uten meny. */
export function Ordmerke() {
  return (
    <span className="tall inline-flex items-center gap-2 text-3xl">
      <span className="text-accent">
        <Logo storrelse={34} />
      </span>
      Bilhold
    </span>
  );
}
