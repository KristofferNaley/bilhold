export interface Dokumentfilter {
  type: string; // "alle", en dokumenttype, eller "" for uten type
  bil: string; // vehicleId som tekst, eller ""
  leverandor: string; // nøkkel fra leverandorNokkel, eller ""
  aar: string; // "2025", "uten" eller ""
  sok: string;
}
export const TOMT_FILTER: Dokumentfilter = { type: "alle", bil: "", leverandor: "", aar: "", sok: "" };

interface Rad {
  vehicleId: number;
  regnr: string;
  navn: string;
  originalnavn: string;
  dokumenttype: string | null;
  dokumentDato: string | null;
  leverandor: string | null;
}

/** «EKSEMPELVERKSTED AS» og «Eksempelverksted AS» er samme leverandør i filteret. */
export const leverandorNokkel = (l: string) => l.trim().toLocaleLowerCase("nb");

/** `utenom` hopper over ett felt, så antallet bak hvert valg kan regnes ut fra de andre filtrene. */
export function filtrer<T extends Rad>(rader: T[], f: Dokumentfilter, utenom?: keyof Dokumentfilter): T[] {
  const paa = (k: keyof Dokumentfilter) => k !== utenom && f[k] !== TOMT_FILTER[k];
  const ord = f.sok.toLocaleLowerCase("nb").split(/\s+/).filter(Boolean);
  return rader.filter((d) => {
    if (utenom !== "type" && f.type !== "alle" && (d.dokumenttype ?? "") !== f.type) return false;
    if (paa("bil") && String(d.vehicleId) !== f.bil) return false;
    if (paa("leverandor") && leverandorNokkel(d.leverandor ?? "") !== f.leverandor) return false;
    if (paa("aar") && (d.dokumentDato?.slice(0, 4) ?? "uten") !== f.aar) return false;
    if (paa("sok")) {
      const tekst = `${d.navn} ${d.originalnavn} ${d.leverandor ?? ""} ${d.regnr}`.toLocaleLowerCase("nb");
      if (!ord.every((o) => tekst.includes(o))) return false;
    }
    return true;
  });
}
