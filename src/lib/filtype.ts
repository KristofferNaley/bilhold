/**
 * Gjenkjenner filtype fra innholdet (magiske bytes). Vi stoler ikke på MIME-typen nettleseren oppgir.
 */
export type Filtype = { mime: string; ext: string; type: "bilde" | "pdf" };

export const MAKS_FILSTORRELSE = 15 * 1024 * 1024; // 15 MB

const starterMed = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

export function gjenkjennFiltype(b: Uint8Array): Filtype | null {
  if (b.length < 12) return null;
  if (starterMed(b, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg", type: "bilde" };
  if (starterMed(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext: "png", type: "bilde" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp", type: "bilde" };
  if (ascii(b, 4, 8) === "ftyp") {
    const brand = ascii(b, 8, 12);
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand)) return { mime: "image/heic", ext: "heic", type: "bilde" };
    if (brand === "avif") return { mime: "image/avif", ext: "avif", type: "bilde" };
  }
  if (ascii(b, 0, 5) === "%PDF-") return { mime: "application/pdf", ext: "pdf", type: "pdf" };
  return null;
}
