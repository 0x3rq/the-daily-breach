/**
 * Tipos y constantes compartidos entre la web y el script de ingesta.
 * Este archivo no debe importar nada del cliente ni del servidor.
 */

export const RELEVANCE_LEVELS = ["Crítica", "Alta", "Media", "Informativa"] as const;
export type Relevance = (typeof RELEVANCE_LEVELS)[number];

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
