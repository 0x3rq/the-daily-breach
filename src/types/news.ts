/**
 * Tipos y constantes compartidos entre la web y el script de ingesta.
 * Este archivo no debe importar nada del cliente ni del servidor.
 */

export const RELEVANCE_LEVELS = ["Crítica", "Alta", "Media", "Informativa"] as const;
export type Relevance = (typeof RELEVANCE_LEVELS)[number];

/** Semáforo de gravedad orientado al lector («¿me afecta?»). */
export const SEVERITY_LEVELS = ["Informativo", "Normal", "Importante", "Crítico"] as const;
export type Severity = (typeof SEVERITY_LEVELS)[number];

/** Severidad deducida para noticias antiguas que aún no traen el campo. */
export function severityFromRelevance(relevancia: Relevance): Severity {
  if (relevancia === "Crítica") return "Importante";
  if (relevancia === "Alta" || relevancia === "Media") return "Normal";
  return "Informativo";
}

/** Relevancia editorial coherente con el semáforo para noticias nuevas. */
export function relevanceFromSeverity(severity: Severity): Relevance {
  if (severity === "Crítico") return "Crítica";
  if (severity === "Importante") return "Alta";
  if (severity === "Normal") return "Media";
  return "Informativa";
}

/** Frase de respaldo para noticias antiguas o si el LLM omite `me_afecta`. */
export const FALLBACK_ME_AFECTA: Record<Severity, string> = {
  Crítico:
    "Revisa si usas los productos o servicios afectados y aplica cuanto antes las medidas urgentes indicadas por la fuente.",
  Importante:
    "Es un asunto relevante, pero no exige una acción inmediata de la mayoría de lectores; revisa si te afecta directamente y sigue las recomendaciones de la fuente.",
  Normal:
    "Es una noticia de seguimiento informativo: no requiere que hagas nada por tu parte salvo que uses los servicios mencionados.",
  Informativo:
    "Es una recomendación práctica o de contexto: puedes aplicar los consejos si te resultan útiles, sin que haya una amenaza directa.",
};

export const CATEGORIES = [
  "Vulnerabilidad",
  "Ransomware",
  "Brecha de datos",
  "Ciberespionaje",
  "Ciberataque",
  "Fraude",
  "Regulación",
  "Otras",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Country {
  /** Código ISO 3166-1 alfa-2 en mayúsculas, o "GLOBAL". */
  codigo: string;
  /** Nombre del país en español; "Global" si afecta a varios. */
  nombre: string;
}

/** Una cobertura individual dentro de una noticia agrupada por incidente. */
export interface NewsSource {
  medio: string;
  url: string;
  /** Titular original de esa cobertura, si se conoce. */
  titular_original?: string;
  /** Fecha de publicación de esa cobertura en ISO 8601 UTC. */
  fecha_publicacion?: string;
  /** true en la fuente principal (la que enlazan `url_original` y la tarjeta). */
  principal?: boolean;
}

export interface NewsArticle {
  id: string;
  titulo_es: string;
  resumen_es: string;
  /** Titular original sin traducir, tal como lo publica la fuente. */
  titulo_original: string;
  url_original: string;
  fuente: string;
  /** Fecha de publicación del artículo original en ISO 8601 UTC. */
  fecha_publicacion: string;
  pais: Country;
  relevancia: Relevance;
  /** Semáforo de gravedad; opcional para no romper noticias históricas. */
  gravedad?: Severity;
  /** Respuesta breve y práctica a «¿Me afecta?»; opcional por compatibilidad. */
  me_afecta?: string;
  /** Todas las fuentes que cubren el incidente (la principal primero). Opcional por compatibilidad. */
  fuentes?: NewsSource[];
  categoria: Category;
  cve: string[];
  /** Fecha de ingesta/procesado en ISO 8601 UTC. */
  fecha_ingesta: string;
  /** true solo en las noticias ficticias de muestra. */
  demo?: boolean;
}

export interface NewsData {
  version: 1;
  /** Última vez que se añadieron noticias reales (ISO 8601 UTC). */
  lastUpdated: string;
  /** true mientras la edición contenga únicamente noticias de muestra. */
  esDemo: boolean;
  articles: NewsArticle[];
}

/** Noticia candidata antes de pasar por el LLM. */
export interface FeedArticle {
  id: string;
  titulo_original: string;
  url_original: string;
  fuente: string;
  fecha_publicacion: string;
  extracto_original: string;
}
