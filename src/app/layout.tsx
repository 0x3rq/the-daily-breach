import type { Metadata, Viewport } from "next";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() ?? "";

const siteDescription =
  "The Daily Breach: periódico digital internacional de ciberseguridad en español. Vulnerabilidades, ransomware, brechas de datos, ciberespionaje y regulación, con cobertura mundial y de España, actualizado cada 2 horas.";

export const metadata: Metadata = {
  title: {
    default: "The Daily Breach — Periodismo internacional de ciberseguridad",
    template: "%s · The Daily Breach",
  },
  description: siteDescription,
  applicationName: "The Daily Breach",
  authors: [{ name: "0x3rq", url: "https://github.com/0x3rq" }],
  creator: "The Daily Breach",
  publisher: "The Daily Breach",
  keywords: [
    "The Daily Breach",
    "ciberseguridad",
    "vulnerabilidades",
    "ransomware",
    "zero-day",
    "brechas de datos",
    "ciberespionaje",
    "CVE",
    "noticias de seguridad",
  ],
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "es_ES",
    siteName: "The Daily Breach",
    title: "The Daily Breach — Periodismo internacional de ciberseguridad",
    description: siteDescription,
  },
  twitter: {
    card: "summary",
    title: "The Daily Breach — Periodismo internacional de ciberseguridad",
    description: siteDescription,
  },
  icons: {
    icon: [{ url: `${basePath}/favicon.svg`, type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF9F6" },
    { media: "(prefers-color-scheme: dark)", color: "#111110" },
  ],
};

/**
 * Se ejecuta antes de pintar la página para aplicar el tema guardado (o el
 * del sistema) sin destellos. El atributo `data-theme` lo gestiona este script
 * y el conmutador; CSS usa `:root:not([data-theme])` como respaldo sin JS.
 */
const themeInitScript = `(function(){try{var k="daily-breach-theme",s=window.localStorage.getItem(k),t=s==="light"||s==="dark"?s:(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t;}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <a
          href="#portada"
          className="sr-only z-50 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Saltar a la portada
        </a>
        {children}
      </body>
    </html>
  );
}
