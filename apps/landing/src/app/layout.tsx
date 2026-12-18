import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { FloatingWhatsAppButton } from "@/components/ui/FloatingWhatsAppButton";
import { JsonLd } from "@/components/seo/JsonLd";
import { SITE_URL, siteJsonLd } from "@/lib/seo";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "IngeFact — Facturación, nómina electrónica y documento soporte DIAN",
    template: "%s | IngeFact",
  },
  description:
    "Emite facturas, notas, nómina electrónica y documento soporte, y acepta las facturas que recibes (RADIAN), desde un solo lugar.",
  openGraph: {
    type: "website",
    locale: "es_CO",
    siteName: "IngeFact",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-scroll-behavior: Next desactiva el scroll suave del html mientras
    // cambia de página; sin él, la página nueva abría al final.
    <html lang="es-CO" className={inter.variable} data-scroll-behavior="smooth">
      <body className="font-sans text-neutralCustom-800 antialiased">
        <JsonLd data={siteJsonLd()} />
        {children}
        <FloatingWhatsAppButton />
      </body>
    </html>
  );
}
