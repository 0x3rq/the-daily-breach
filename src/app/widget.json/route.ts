import rawNews from "../../../data/news.json";
import { NewsDataSchema } from "../../../scripts/lib/schemas";
import { buildWidgetPayload } from "@/lib/widget";

// Se prerenderiza en el build como out/widget.json; el widget de Android lo
// descarga cada mañana a las 07:00 (hora local del teléfono).
export const dynamic = "force-static";

export function GET(): Response {
  const parsed = NewsDataSchema.safeParse(rawNews);
  if (!parsed.success) {
    throw new Error(`data/news.json no cumple el esquema de noticias: ${parsed.error.message}`);
  }

  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").trim();
  const siteOrigin = (process.env.WIDGET_SITE_ORIGIN ?? "https://0x3rq.github.io").trim();
  const payload = buildWidgetPayload(parsed.data.articles, {
    now: new Date(),
    editionUpdatedAt: parsed.data.lastUpdated,
    siteOrigin,
    basePath,
  });

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
