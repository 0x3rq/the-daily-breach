import type { Metadata } from "next";
import rawNews from "../../../data/news.json";
import { NewsDataSchema } from "../../../scripts/lib/schemas";
import CountryMap from "@/components/CountryMap";
import type { NewsData } from "@/types/news";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Mapa mundial de ciberseguridad",
  description:
    "Mapa mundial interactivo de noticias de ciberseguridad por país: ataques, vulnerabilidades, brechas, ransomware y regulación acumulados durante el último año.",
};

function loadNewsData(): NewsData {
  const parsed = NewsDataSchema.safeParse(rawNews);
  if (!parsed.success) {
    throw new Error(
      `data/news.json no cumple el esquema de noticias. Ejecuta "npm run ingest:dry" o revisa el archivo. Detalle: ${parsed.error.message}`,
    );
  }
  return parsed.data;
}

export default function MapaPage() {
  const data = loadNewsData();
  const buildIso = new Date().toISOString();

  return (
    <CountryMap
      articles={data.articles}
      lastUpdated={data.lastUpdated}
      initialNowIso={buildIso}
      esDemo={data.esDemo}
    />
  );
}
