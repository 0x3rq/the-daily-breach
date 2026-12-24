import type { Category, Relevance } from "../types/news";

export interface RelevanceMeta {
  label: Relevance;
  slug: "critica" | "alta" | "media" | "informativa";
  rank: number;
  description: string;
}

export const RELEVANCE_META: Record<Relevance, RelevanceMeta> = {
  Crítica: {
    label: "Crítica",
    slug: "critica",
    rank: 4,
    description: "Zero-day explotado, brecha masiva, infraestructura crítica o ransomware activo.",
  },
  Alta: {
    label: "Alta",
    slug: "alta",
    rank: 3,
    description: "Vulnerabilidad grave, incidente relevante o respuesta urgente de un organismo.",
  },
  Media: {
    label: "Media",
    slug: "media",
    rank: 2,
    description: "Fallos importantes sin explotación conocida, incidentes limitados o tendencias.",
  },
  Informativa: {
    label: "Informativa",
    slug: "informativa",
    rank: 1,
    description: "Guías, contexto, anuncios y divulgación sin impacto inmediato.",
  },
};

export const RELEVANCE_BY_SLUG = Object.fromEntries(
  Object.values(RELEVANCE_META).map((meta) => [meta.slug, meta.label]),
) as Record<RelevanceMeta["slug"], Relevance>;

export const CATEGORY_SHORT: Record<Category, string> = {
  Vulnerabilidad: "Vulnerabilidad",
  Ransomware: "Ransomware",
  "Brecha de datos": "Brecha",
  Ciberespionaje: "Espionaje",
  Ciberataque: "Ataque",
  Fraude: "Fraude",
  Regulación: "Regulación",
  Otras: "Otras",
};

export const INITIAL_VISIBLE = 12;
export const LOAD_STEP = 12;

export const PERIOD_LABELS = {
  todo: "Todo",
  hoy: "Hoy",
  ayer: "Ayer",
  "7d": "Últimos 7 días",
  "30d": "Últimos 30 días",
  fecha: "Fecha exacta",
} as const;

export const SITE_NAME = "The Daily Breach";
export const SITE_TAGLINE = "Periodismo internacional de ciberseguridad";
