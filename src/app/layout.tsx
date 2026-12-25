import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fontfilene ligger i src/fonts (OFL), så appen ikke henter noe fra Google. «ext» dekker bl.a. Š.
const plex = localFont({
  src: [
    { path: "../fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400" },
    { path: "../fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500" },
    { path: "../fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600" },
  ],
  variable: "--font-plex",
  display: "swap",
  adjustFontFallback: false,
});
const plexExt = localFont({
  src: [
    { path: "../fonts/ibm-plex-sans-latin-ext-400-normal.woff2", weight: "400" },
    { path: "../fonts/ibm-plex-sans-latin-ext-500-normal.woff2", weight: "500" },
    { path: "../fonts/ibm-plex-sans-latin-ext-600-normal.woff2", weight: "600" },
  ],
  variable: "--font-plex-ext",
  display: "swap",
  preload: false,
});
const fraunces = localFont({
  src: [
    { path: "../fonts/fraunces-latin-600-normal.woff2", weight: "600" },
    { path: "../fonts/fraunces-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-fraunces",
  display: "swap",
  adjustFontFallback: false,
});
const frauncesExt = localFont({
  src: [
    { path: "../fonts/fraunces-latin-ext-600-normal.woff2", weight: "600" },
    { path: "../fonts/fraunces-latin-ext-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-fraunces-ext",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Bilhold",
  description: "Loggbok og økonomi for bilene dine",
  appleWebApp: { capable: true, title: "Bilhold", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4efe6" },
    { media: "(prefers-color-scheme: dark)", color: "#171613" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nb" className={`${plex.variable} ${plexExt.variable} ${fraunces.variable} ${frauncesExt.variable}`}>
      <body className="min-h-dvh bg-bg font-sans text-tekst antialiased">
        {children}
      </body>
    </html>
  );
}
