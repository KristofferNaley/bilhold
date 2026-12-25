import "server-only";
import convert from "heic-convert";
import type { Filtype } from "./filtype";

const JPEG: Filtype = { mime: "image/jpeg", ext: "jpg", type: "bilde" };

/** HEIC/HEIF (iPhone) vises ikke i Chrome, Edge og Firefox på Windows. Vi lagrer derfor alltid JPEG. */
export const erHeic = (mime: string) => mime === "image/heic" || mime === "image/heif";

export async function heicTilJpeg(buf: Buffer): Promise<Buffer> {
  // libheif bruker EXIF/irot ved dekoding, så bildet kommer ut riktig vei
  const ut = await convert({ buffer: buf, format: "JPEG", quality: 0.9 });
  return Buffer.from(ut);
}

/** Gjør om HEIC til JPEG. Andre filtyper returneres uendret. Navnet får .jpg i stedet for .heic. */
export async function normaliserBilde(navn: string, buf: Buffer, ft: Filtype): Promise<{ navn: string; buf: Buffer; ft: Filtype }> {
  if (!erHeic(ft.mime)) return { navn, buf, ft };
  return { navn: navn.replace(/\.(heic|heif)$/i, "") + ".jpg", buf: await heicTilJpeg(buf), ft: JPEG };
}
