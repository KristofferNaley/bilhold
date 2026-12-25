/** Dato og klokkeslett for visning, i norsk tid. */
export const tid = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("nb-NO", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Oslo" }).format(d) : "aldri";
