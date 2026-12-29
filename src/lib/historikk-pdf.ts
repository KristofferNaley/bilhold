import "server-only";
/**
 * Historikken som PDF i profilen «Servicehefte», med de valgte vedleggene bakerst.
 * Alle mål er i punkt. `y` regnes fra toppen av siden og nedover, og snus først når noe tegnes.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@cantoo/fontkit";
import {
  PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
  appendBezierCurve,
  clip,
  closePath,
  degrees,
  endPath,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from "@cantoo/pdf-lib";
import sharp from "sharp";
import { heicTilJpeg } from "./bilde";
import { kr } from "./format";
import { gjenkjennFiltype } from "./filtype";
import type { HistorikkDokument, HistorikkModell } from "./historikk-modell";
import type { Kategori } from "./kategorier";

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
// Samme verdier som lys modus i globals.css
const F = {
  papir: hex("#f4efe6"),
  kant: hex("#ddd3c2"),
  tekst: hex("#23211d"),
  dempet: hex("#5e574c"),
  accent: hex("#9a3f1d"),
  morkAccent: hex("#e9b197"),
  morkDempet: hex("#c4bcad"),
};
const KATEGORIFARGE: Partial<Record<Kategori, RGB>> = {
  service: hex("#5b4b8a"),
  eu_kontroll: hex("#2f5a22"),
  reparasjon: hex("#9b2f4a"),
  dekk: hex("#2f5277"),
};

const A4: [number, number] = [595.28, 841.89];
const MARG = 48;
const BREDDE = A4[0] - 2 * MARG;
const TOPP = 64; // under den løpende toppen
const BUNN = A4[1] - 56;
const LOGO = ["M10 8h28v32l-7-5-7 5-7-5-7 5z", "M17 18h14M17 25h9"];

interface Stil {
  font: PDFFont;
  str: number;
  farge: RGB;
}
interface Bit {
  tekst: string;
  stil: Stil;
  /** Nummeret på vedlegget teksten lenker til */
  vedlegg?: number;
}
type Linje = (Bit & { x: number; bredde: number })[];

export interface HistorikkPdfValg {
  medBelop: boolean;
  /** Id-er på vedleggene som skal med. Ukjente id-er ignoreres. */
  valgte: ReadonlySet<number>;
  /** Ferdig beskåret JPEG */
  bilbilde?: Buffer | null;
  hentFil: (id: number) => Promise<Buffer>;
}

let fontfiler: Promise<Buffer[]> | null = null;
const lesFonter = () =>
  (fontfiler ??= Promise.all(
    ["Fraunces_700Bold", "IBMPlexSans_400Regular", "IBMPlexSans_500Medium", "IBMPlexSans_600SemiBold"].map((f) =>
      readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), "src/fonts/pdf", `${f}.ttf`)),
    ),
  ));

/** Beskjærer bilbildet til 4:3 rundt valgt fokus, slik det vises i appen. */
export async function beskjaerBilbilde(fil: Buffer, fokusX: number, fokusY: number): Promise<Buffer> {
  const { data, info } = await sharp(fil, { failOn: "none" }).rotate().flatten({ background: "#ffffff" }).toBuffer({ resolveWithObject: true });
  const bredde = Math.min(info.width, Math.round((info.height * 4) / 3));
  const hoyde = Math.min(info.height, Math.round((info.width * 3) / 4));
  return sharp(data)
    .extract({ left: Math.round(((info.width - bredde) * fokusX) / 100), top: Math.round(((info.height - hoyde) * fokusY) / 100), width: bredde, height: hoyde })
    .resize({ width: 800, height: 600, withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
}

export async function lagHistorikkPdf(m: HistorikkModell, valg: HistorikkPdfValg): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Bilhold historikk - ${m.bilnavn} - ${m.regnr}`, { showInWindowTitleBar: true });
  doc.setCreator("Bilhold");
  doc.setProducer("Bilhold");
  doc.setLanguage("nb-NO");
  const [fraunces, plex, medium, halvfet] = (await Promise.all((await lesFonter()).map((f) => doc.embedFont(f, { subset: true })))) as [PDFFont, PDFFont, PDFFont, PDFFont];

  /* Tekst */
  const tegnsett = new Map<PDFFont, Set<number>>();
  /** Bytter ut det fonten ikke kan vise (f.eks. emoji), så teksten ikke får tomme bokser. */
  const rens = (t: string, font: PDFFont) => {
    let sett = tegnsett.get(font);
    if (!sett) tegnsett.set(font, (sett = new Set(font.getCharacterSet())));
    return [...t.normalize("NFC").replace(/\u202f/g, "\u00a0").replace(/[\t\r]/g, " ")].filter((c) => sett.has(c.codePointAt(0)!)).join("");
  };
  const mal = (t: string, s: Stil) => s.font.widthOfTextAtSize(t, s.str);
  const ny = (font: PDFFont, str: number, farge: RGB = F.tekst): Stil => ({ font, str, farge });
  const S = {
    brod: ny(plex, 9.5),
    brodDempet: ny(plex, 9.5, F.dempet),
    brodHalvfet: ny(halvfet, 9.5),
    lenke: ny(medium, 9.5, F.accent),
    etikett: ny(medium, 8, F.dempet),
    liten: ny(plex, 8, F.dempet),
    h2: ny(fraunces, 14),
  };

  /** Bryter tekst med flere stiler til linjer. Ord som er bredere enn linjen, deles. */
  function bryt(biter: Bit[], bredde: number): Linje[] {
    const linjer: Linje[] = [[]];
    let x = 0;
    const leggTil = (tekst: string, b: Bit) => {
      const w = mal(tekst, b.stil);
      const linje = linjer.at(-1)!;
      const siste = linje.at(-1);
      if (siste && siste.stil === b.stil && siste.vedlegg === b.vedlegg) {
        siste.tekst += tekst;
        siste.bredde += w;
      } else linje.push({ ...b, tekst, x, bredde: w });
      x += w;
    };
    const nyLinje = () => {
      linjer.push([]);
      x = 0;
    };
    for (const b of biter) {
      b.tekst.split("\n").forEach((avsnitt, i) => {
        if (i > 0) nyLinje();
        // Bare vanlig mellomrom deler linjen, så «12 345 km» med hardt mellomrom holder sammen
        for (const del of rens(avsnitt, b.stil.font).match(/ +|[^ ]+/g) ?? []) {
          if (del.startsWith(" ")) {
            if (x > 0) leggTil(" ", b);
            continue;
          }
          if (x > 0 && x + mal(del, b.stil) > bredde) nyLinje();
          let rest = del;
          while (mal(rest, b.stil) > bredde) {
            let n = rest.length - 1;
            while (n > 1 && mal(rest.slice(0, n), b.stil) > bredde) n--;
            leggTil(rest.slice(0, n), b);
            nyLinje();
            rest = rest.slice(n);
          }
          leggTil(rest, b);
        }
      });
    }
    return linjer;
  }
  const kutt = (t: string, s: Stil, bredde: number) => {
    let ren = rens(t.replace(/\n/g, " "), s.font);
    if (mal(ren, s) <= bredde) return ren;
    while (ren && mal(`${ren}…`, s) > bredde) ren = ren.slice(0, -1);
    return `${ren.trimEnd()}…`;
  };

  /* Sider */
  let side!: PDFPage;
  let y = 0;
  const lenker: { side: PDFPage; rect: [number, number, number, number]; vedlegg: number }[] = [];
  const skriv = (t: string, x: number, grunnlinje: number, s: Stil, p = side) => {
    const ren = rens(t, s.font);
    if (ren) p.drawText(ren, { x, y: p.getHeight() - grunnlinje, size: s.str, font: s.font, color: s.farge });
  };
  const skrivHoyre = (t: string, hoyre: number, grunnlinje: number, s: Stil, p = side) => skriv(t, hoyre - mal(rens(t, s.font), s), grunnlinje, s, p);
  const skrivLinje = (l: Linje, x: number, grunnlinje: number) => {
    for (const b of l) {
      skriv(b.tekst, x + b.x, grunnlinje, b.stil);
      if (b.vedlegg != null) lenke(b.vedlegg, x + b.x, grunnlinje - b.stil.str, b.bredde, b.stil.str * 1.35);
    }
  };
  const lenke = (vedlegg: number, x: number, topp: number, bredde: number, hoyde: number) => {
    const h = side.getHeight();
    lenker.push({ side, rect: [x, h - topp - hoyde, x + bredde, h - topp], vedlegg });
  };
  const flate = (x: number, topp: number, bredde: number, hoyde: number, farge: RGB, p = side) =>
    p.drawRectangle({ x, y: p.getHeight() - topp - hoyde, width: bredde, height: hoyde, color: farge });
  const strek = (topp: number, farge = F.kant, tykkelse = 0.75) =>
    side.drawLine({ start: { x: MARG, y: side.getHeight() - topp }, end: { x: A4[0] - MARG, y: side.getHeight() - topp }, thickness: tykkelse, color: farge });
  const logo = (x: number, topp: number, storrelse: number, farge: RGB, p = side) => {
    for (const d of LOGO) p.drawSvgPath(d, { x, y: p.getHeight() - topp, scale: storrelse / 48, borderColor: farge, borderWidth: 3 });
  };
  const nySide = () => {
    side = doc.addPage(A4);
    logo(MARG - 3, 24, 16, F.accent);
    skriv("Bilhold", MARG + 15, 36, ny(fraunces, 11));
    skrivHoyre(`${kutt(m.bilnavn, S.liten, 300)} · ${m.regnr}`, A4[0] - MARG, 36, S.liten);
    strek(46);
    y = TOPP + 4;
  };
  const plassTil = (hoyde: number) => {
    if (y + hoyde > BUNN) nySide();
  };

  /* Forside */
  side = doc.addPage(A4);
  flate(0, 0, A4[0], 72, F.tekst);
  flate(0, 72, A4[0], 3, F.accent);
  logo(MARG - 6, 20, 32, F.morkAccent);
  skriv("Bilhold", MARG + 30, 44, ny(fraunces, 21, F.papir));
  skrivHoyre("Kjøretøyhistorikk", A4[0] - MARG, 36, ny(medium, 10, F.papir));
  skrivHoyre(`Utarbeidet ${m.utarbeidet}`, A4[0] - MARG, 50, ny(plex, 8.5, F.morkDempet));
  y = 100;

  const bilde = valg.bilbilde ? await doc.embedJpg(valg.bilbilde) : null;
  const bildeB = bilde ? 168 : 0;
  const bildeH = bilde ? 126 : 0;
  if (bilde) {
    avrundetBilde(side, bilde, A4[0] - MARG - bildeB, A4[1] - y - bildeH, bildeB, bildeH, 7);
  }
  const tittelBredde = BREDDE - (bilde ? bildeB + 24 : 0);
  const tittelStil = ny(fraunces, 27);
  let ty = y + 26;
  for (const l of bryt([{ tekst: m.bilnavn, stil: tittelStil }], tittelBredde).slice(0, 3)) {
    skrivLinje(l, MARG, ty);
    ty += 32;
  }
  // Skiltet er den tydeligste kjenningen for en kjøper
  const skiltStil = ny(halvfet, 15);
  const skiltB = mal(m.regnr, skiltStil) + 24;
  side.drawRectangle({ x: MARG + 0.5, y: A4[1] - ty - 12, width: skiltB, height: 25, borderColor: F.tekst, borderWidth: 1 });
  skriv(m.regnr, MARG + 12.5, ty + 5, skiltStil);
  y = Math.max(y + bildeH, ty + 14) + 20;

  /* Bilinfo: korte felt i to kolonner, lange i full bredde under */
  {
    const kolB = (BREDDE - 32 - 20) / 2;
    const etikettB = 112;
    // Navn og regnr står allerede øverst
    const info = m.info.filter(([k]) => k !== "Registreringsnummer" && k !== "Merke og modell");
    const alle = info.map(([k, v]) => ({ k, linjer: bryt([{ tekst: v, stil: S.brodHalvfet }], kolB - etikettB) }));
    const korte = alle.filter((f) => f.linjer.length === 1);
    const lange = info.filter(([k]) => !korte.some((f) => f.k === k)).map(([k, v]) => ({ k, linjer: bryt([{ tekst: v, stil: S.brod }], BREDDE - 32 - etikettB) }));
    const rader = Math.ceil(korte.length / 2);
    const LH = 16;
    const hoyde = rader * LH + 20;
    if (rader > 0) {
      flate(MARG, y, BREDDE, hoyde, F.papir);
      flate(MARG, y, 3, hoyde, F.accent);
    }
    korte.forEach((f, i) => {
      const x = MARG + 16 + Math.floor(i / rader) * (kolB + 20);
      const gy = y + 21 + (i % rader) * LH;
      skriv(f.k, x, gy, S.etikett);
      skrivLinje(f.linjer[0]!, x + etikettB, gy);
    });
    if (rader > 0) y += hoyde + 6;
    for (const f of lange) {
      plassTil(26);
      f.linjer.forEach((l, i) => {
        plassTil(13);
        if (i === 0) skriv(f.k, MARG + 16, y + 12, S.etikett);
        skrivLinje(l, MARG + 16 + etikettB, y + 12);
        y += 13;
      });
      y += 5;
    }
    y += 14;
  }

  /* Hendelser */
  const vedlegg: { dok: HistorikkDokument; nr: number }[] = [];
  for (const g of m.grupper) for (const l of g.linjer) for (const dok of l.dokumenter) if (valg.valgte.has(dok.id)) vedlegg.push({ dok, nr: vedlegg.length + 1 });
  const nrFor = new Map(vedlegg.map((v) => [v.dok.id, v.nr]));

  const KOL = { dato: MARG, km: MARG + 78, hva: MARG + 146 };
  const HOYRE = A4[0] - MARG;
  const LH = 13;
  const overskrift = (navn: string, antall: number | null, farge: RGB) => {
    flate(MARG, y + 3, 4, 13, farge);
    skriv(navn, MARG + 12, y + 14, S.h2);
    if (antall != null) skriv(String(antall), MARG + 12 + mal(navn, S.h2) + 7, y + 14, ny(medium, 9.5, F.dempet));
    y += 24;
  };
  const kolonner = (medBelop: boolean) => {
    skriv("Dato", KOL.dato, y + 9, S.etikett);
    skriv("Km", KOL.km, y + 9, S.etikett);
    skriv("Hva og hvor", KOL.hva, y + 9, S.etikett);
    if (medBelop) skrivHoyre("Beløp", HOYRE, y + 9, S.etikett);
    y += 15;
    strek(y, F.tekst, 0.75);
  };

  for (const g of m.grupper) {
    const medBelop = valg.medBelop && g.linjer.some((l) => l.belop != null);
    const hvaB = HOYRE - KOL.hva - (medBelop ? 72 : 0);
    const rader = g.linjer.map((l) => {
      const biter: Bit[] = [];
      if (l.kategori) biter.push({ tekst: l.hva || l.hvor ? `${l.kategori}. ` : l.kategori, stil: S.brodHalvfet });
      if (l.hva) biter.push({ tekst: l.hva.trim(), stil: S.brod });
      if (l.hvor) biter.push({ tekst: `${l.hva ? " · " : ""}${l.hvor}`, stil: S.brodDempet });
      if (biter.length === 0) biter.push({ tekst: "–", stil: S.brodDempet });
      for (const d of l.dokumenter) {
        const nr = nrFor.get(d.id);
        if (nr == null) continue;
        biter.push({ tekst: " · ", stil: S.brodDempet }, { tekst: `Vedlegg\u00a0${nr}`, stil: S.lenke, vedlegg: nr });
      }
      return { l, linjer: bryt(biter, hvaB), datoLinjer: bryt([{ tekst: l.dato, stil: S.brod }], KOL.km - KOL.dato - 6) };
    });
    const radH = (r: (typeof rader)[number]) => Math.max(r.linjer.length, r.datoLinjer.length) * LH + 11;
    // Overskriften skal aldri stå alene nederst på en side
    plassTil(24 + 15 + Math.min(radH(rader[0]!), 200));
    overskrift(g.navn, g.linjer.length, KATEGORIFARGE[g.farge] ?? F.dempet);
    kolonner(medBelop);
    rader.forEach((r, i) => {
      const nyTopp = () => {
        nySide();
        skriv(`${g.navn}, fortsetter`, MARG, y + 9, S.etikett);
        y += 16;
        kolonner(medBelop);
      };
      // Rader holdes samlet. Bare notater som er lengre enn en halv side, deles.
      if (y + radH(r) > BUNN && (radH(r) < 360 || y + 60 > BUNN)) nyTopp();
      y += 5;
      const antall = Math.max(r.linjer.length, r.datoLinjer.length);
      for (let n = 0; n < antall; n++) {
        if (y + LH > BUNN) {
          nyTopp();
          y += 5;
        }
        const gy = y + 10;
        if (r.datoLinjer[n]) skrivLinje(r.datoLinjer[n]!, KOL.dato, gy);
        if (n === 0) {
          skriv(r.l.km ?? "–", KOL.km, gy, r.l.km ? S.brod : S.brodDempet);
          if (medBelop) skrivHoyre(r.l.belop != null ? kr(r.l.belop) : "–", HOYRE, gy, r.l.belop != null ? S.brod : S.brodDempet);
        }
        if (r.linjer[n]) skrivLinje(r.linjer[n]!, KOL.hva, gy);
        y += LH;
      }
      y += 6;
      if (i < rader.length - 1) strek(y);
    });
    y += 18;
  }
  if (m.grupper.length === 0) {
    skriv("Ingen hendelser er registrert.", MARG, y + 10, S.brodDempet);
    y += 28;
  }
  if (m.kmTekst) {
    const linjer = bryt([{ tekst: m.kmTekst, stil: S.brod }], BREDDE - 12);
    plassTil(24 + linjer.length * LH);
    overskrift("Km-avlesninger", null, F.accent);
    for (const l of linjer) {
      skrivLinje(l, MARG + 12, y + 8);
      y += LH;
    }
    y += 18;
  }

  /* Vedleggsliste. Sidetallene fylles inn når vedleggene er på plass. */
  const sidetall: { side: PDFPage; y: number; nr: number }[] = [];
  if (vedlegg.length > 0) {
    plassTil(24 + 20 * Math.min(vedlegg.length, 3));
    overskrift("Vedlegg", vedlegg.length, F.accent);
    for (const v of vedlegg) {
      plassTil(17);
      const navn = kutt(v.dok.navn, S.brod, 190);
      skriv(String(v.nr), MARG + 12, y + 10, S.lenke);
      skriv(navn, MARG + 34, y + 10, S.brod);
      const x = MARG + 34 + mal(navn, S.brod) + 8;
      skriv(kutt(v.dok.gjelder, S.brodDempet, HOYRE - 50 - x), x, y + 10, S.brodDempet);
      lenke(v.nr, MARG, y - 2, BREDDE, 16);
      sidetall.push({ side, y: y + 10, nr: v.nr });
      y += 17;
    }
  }

  /* Vedleggene */
  const forsteSide = new Map<number, PDFPage>();
  const historikksider = doc.getPageCount();
  for (const v of vedlegg) {
    const start = doc.getPageCount();
    try {
      await settInn(await valg.hentFil(v.dok.id));
    } catch (e) {
      console.warn(`Vedlegg ${v.dok.id} kunne ikke settes inn i historikken:`, (e as Error).message);
      while (doc.getPageCount() > start) doc.removePage(doc.getPageCount() - 1);
      const p = doc.addPage(A4);
      skriv("Filen kunne ikke settes inn i PDF-en.", MARG, 100, S.brodHalvfet, p);
      skriv("Den kan være skadet eller passordbeskyttet. Originalen ligger i Bilhold.", MARG, 116, S.brodDempet, p);
    }
    const sider = doc.getPages().slice(start);
    forsteSide.set(v.nr, sider[0]!);
    sider.forEach((p, i) => {
      const b = p.getWidth();
      flate(0, 0, b, 34, F.papir, p);
      flate(0, 34, b, 1.5, F.accent, p);
      const nr = `Vedlegg ${v.nr}`;
      const nrStil = ny(fraunces, 12, F.accent);
      skriv(nr, 24, 22, nrStil, p);
      const antall = sider.length > 1 ? `${i + 1} av ${sider.length}` : "";
      if (antall) skrivHoyre(antall, b - 24, 21.5, S.liten, p);
      const x = 24 + mal(nr, nrStil) + 12;
      const stil = ny(plex, 9);
      skriv(kutt([v.dok.navn, v.dok.gjelder].filter(Boolean).join(" · "), stil, b - x - 70), x, 21.5, stil, p);
    });
  }

  /** Legger filen inn på nye sider, skalert ned så den får plass mellom vedleggstoppen og sidetallet. */
  async function settInn(fil: Buffer) {
    const type = gjenkjennFiltype(fil);
    if (!type) throw new Error("ukjent filtype");
    if (type.type === "bilde") {
      const kilde = type.ext === "heic" ? await heicTilJpeg(fil) : fil;
      const jpeg = await sharp(kilde, { failOn: "none" })
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      const b = await doc.embedJpg(jpeg);
      const { p, boks } = vedleggsside(b.width, b.height);
      const s = Math.min(boks.b / b.width, boks.h / b.height, 1.5);
      p.drawImage(b, { x: boks.x + (boks.b - b.width * s) / 2, y: boks.y + boks.h - b.height * s, width: b.width * s, height: b.height * s });
      return;
    }
    let kilde = await PDFDocument.load(fil, { password: "" });
    try {
      // Utfylte skjemafelt ligger utenfor sideinnholdet og må flates ut for å bli med
      if (kilde.getForm().getFields().length > 0) kilde.getForm().flatten();
    } catch {
      kilde = await PDFDocument.load(fil, { password: "" });
    }
    for (const org of kilde.getPages()) {
      const c = org.getCropBox();
      const vinkel = ((org.getRotation().angle % 360) + 360) % 360;
      const paaTvers = vinkel === 90 || vinkel === 270;
      const [vb, vh] = paaTvers ? [c.height, c.width] : [c.width, c.height];
      const { p, boks } = vedleggsside(vb, vh);
      if (!org.node.Contents()) continue; // blank side
      const e = await doc.embedPage(org, { left: c.x, bottom: c.y, right: c.x + c.width, top: c.y + c.height });
      const s = Math.min(boks.b / vb, boks.h / vh, 1.5);
      const x = boks.x + (boks.b - vb * s) / 2;
      const bunn = boks.y + boks.h - vh * s;
      // /Rotate er med klokken, drawPage roterer mot klokken rundt nedre venstre hjørne
      const hjorne = { 0: [0, 0], 90: [0, vh], 180: [vb, vh], 270: [vb, 0] }[vinkel] ?? [0, 0];
      p.drawPage(e, { x: x + hjorne[0]! * s, y: bunn + hjorne[1]! * s, xScale: s, yScale: s, rotate: degrees(-vinkel) });
    }
    if (kilde.getPageCount() === 0) throw new Error("ingen sider");
  }
  function vedleggsside(b: number, h: number) {
    const p = doc.addPage(b > h ? [A4[1], A4[0]] : A4);
    return { p, boks: { x: 24, y: 34, b: p.getWidth() - 48, h: p.getHeight() - 34 - 46 } };
  }

  /* Sidetall og lenker til slutt, når antall sider er kjent */
  const sider = doc.getPages();
  sider.forEach((p, i) => {
    const marg = i >= historikksider ? 24 : MARG;
    skriv(`Historikk for ${m.regnr} · ${m.utarbeidet}`, marg, p.getHeight() - 20, S.liten, p);
    skrivHoyre(`Side ${i + 1} av ${sider.length}`, p.getWidth() - marg, p.getHeight() - 20, S.liten, p);
  });
  for (const s of sidetall) skrivHoyre(`side ${sider.indexOf(forsteSide.get(s.nr)!) + 1}`, HOYRE, s.y, S.brodDempet, s.side);
  for (const l of lenker) {
    const annot = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: l.rect, Border: [0, 0, 0], Dest: [forsteSide.get(l.vedlegg)!.ref, "Fit"] });
    l.side.node.addAnnot(doc.context.register(annot));
  }
  return doc.save();
}

function avrundetBilde(p: PDFPage, b: PDFImage, x: number, y: number, w: number, h: number, r: number) {
  const k = r * 0.5523;
  p.pushOperators(
    pushGraphicsState(),
    moveTo(x + r, y),
    lineTo(x + w - r, y),
    appendBezierCurve(x + w - r + k, y, x + w, y + r - k, x + w, y + r),
    lineTo(x + w, y + h - r),
    appendBezierCurve(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h),
    lineTo(x + r, y + h),
    appendBezierCurve(x + r - k, y + h, x, y + h - r + k, x, y + h - r),
    lineTo(x, y + r),
    appendBezierCurve(x, y + r - k, x + r - k, y, x + r, y),
    closePath(),
    clip(),
    endPath(),
  );
  p.drawImage(b, { x, y, width: w, height: h });
  p.pushOperators(popGraphicsState());
}
