import rawNews from "../../data/news.json";
import { NewsDataSchema } from "../../scripts/lib/schemas";
import NewsDesk from "@/components/NewsDesk";
import type { NewsData } from "@/types/news";

export const dynamic = "force-static";

function loadNewsData(): NewsData {
  const parsed = NewsDataSchema.safeParse(rawNews);
  if (!parsed.success) {
    throw new Error(
      `data/news.json no cumple el esquema de noticias. Ejecuta "npm run ingest:dry" o revisa el archivo. Detalle: ${parsed.error.message}`,
    );
  }
  return parsed.data;
}

export default function HomePage() {
  const data = loadNewsData();
  // En el HTML estático se usa la hora de compilación; al hidratar, el cliente
  // pasa a la hora local del visitante para calcular "Hoy", "Ayer" y el reloj.
  const buildIso = new Date().toISOString();

  return <NewsDesk data={data} initialNowIso={buildIso} />;
}
