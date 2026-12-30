import {
  FALLBACK_ME_AFECTA,
  severityFromRelevance,
  type Category,
  type NewsArticle,
  type Relevance,
  type Severity,
} from "../types/news";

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

export interface SeverityMeta {
  label: Severity;
  slug: "informativo" | "normal" | "importante" | "critico";
  rank: number;
  description: string;
}

export const SEVERITY_META: Record<Severity, SeverityMeta> = {
  Informativo: {
    label: "Informativo",
    slug: "informativo",
    rank: 1,
    description: "Consejos, guías, aspectos a revisar o anuncios sin ataque ni riesgo inmediato.",
  },
  Normal: {
    label: "Normal",
    slug: "normal",
    rank: 2,
    description: "Cibernoticia corriente o lejana, sin impacto directo ni relevancia especial para ti.",
  },
  Importante: {
    label: "Importante",
    slug: "importante",
    rank: 3,
    description: "Asunto relevante o grave en terceros (por ejemplo, una detención), sin peligro directo para ti.",
  },
  Crítico: {
    label: "Crítico",
    slug: "critico",
    rank: 4,
    description: "Riesgo directo y grave para ti: contraseñas o datos filtrados, hackeo crítico o amenaza inmediata.",
  },
};

/** Gravedad efectiva de una noticia, con compatibilidad para datos históricos. */
export function resolveSeverity(article: Pick<NewsArticle, "gravedad" | "relevancia">): Severity {
  return article.gravedad ?? severityFromRelevance(article.relevancia);
}

/** Texto de «¿Me afecta?», con frase de respaldo para noticias sin el campo. */
export function resolveMeAfecta(article: Pick<NewsArticle, "me_afecta" | "gravedad" | "relevancia">): string {
  const custom = article.me_afecta?.trim();
  return custom ? custom : FALLBACK_ME_AFECTA[resolveSeverity(article)];
}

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
