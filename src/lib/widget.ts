import type { NewsArticle, Relevance } from "../types/news";
import { RELEVANCE_META, SEVERITY_META, resolveSeverity } from "./constants";
import { getArticleSources } from "./coverage";

/** Número de noticias que muestra el widget de Android. */
export const WIDGET_TOP_LIMIT = 5;

export interface WidgetStory {
  id: string;
  titulo_es: string;
  resumen_es: string;
  fuente: string;
  relevancia: Relevance;
  categoria: string;
  pais: { codigo: string; nombre: string };
  fecha_publicacion: string;
  /** Enlace a la noticia dentro de la portada (resumen IA + acceso a la fuente). */
  url: string;
}

export interface WidgetPayload {
  generatedAt: string;
  editionUpdatedAt: string;
  limit: number;
  items: WidgetStory[];
}

export interface BuildWidgetOptions {
  now?: Date;
  editionUpdatedAt?: string;
  /** Origen público del sitio, sin barra final. */
  siteOrigin?: string;
  /** Subdirectorio del sitio (por ejemplo "/the-daily-breach"); vacío en la raíz. */
  basePath?: string;
  limit?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_SITE_ORIGIN = "https://0x3rq.github.io";

function relevanceRank(relevance: Relevance): number {
  return RELEVANCE_META[relevance].rank;
}

function compareImportance(a: NewsArticle, b: NewsArticle): number {
  const severityDiff =
    SEVERITY_META[resolveSeverity(b)].rank - SEVERITY_META[resolveSeverity(a)].rank;
  if (severityDiff !== 0) return severityDiff;
  const relevanceDiff = relevanceRank(b.relevancia) - relevanceRank(a.relevancia);
  if (relevanceDiff !== 0) return relevanceDiff;
  const dateDiff = Date.parse(b.fecha_publicacion) - Date.parse(a.fecha_publicacion);
  if (dateDiff !== 0) return dateDiff;
  return a.id.localeCompare(b.id);
}

function sourceKey(url: string): string {
  return url.trim().replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
}

function titleKey(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Evita que un mismo incidente ocupe dos puestos del widget: descarta noticias
 * que comparten alguna URL de cobertura o un titular equivalente. Al recibir
 * las noticias ya ordenadas por importancia, se conserva la de mayor prioridad.
 */
function uniqueStories(ranked: NewsArticle[]): NewsArticle[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const unique: NewsArticle[] = [];

  for (const article of ranked) {
    const urls = getArticleSources(article)
      .map((source) => sourceKey(source.url))
      .filter(Boolean);
    const key = titleKey(article.titulo_es);
    if (urls.some((url) => seenUrls.has(url)) || (key !== "" && seenTitles.has(key))) continue;
    for (const url of urls) seenUrls.add(url);
    if (key !== "") seenTitles.add(key);
    unique.push(article);
  }

  return unique;
}

/**
 * Elige las noticias más importantes para el widget diario:
 * 1. De las publicadas en las últimas 24 h, las de mayor gravedad
 *    (Crítico > Importante > Normal > Informativo) y, a igualdad, las más recientes.
 * 2. Si en las últimas 24 h no hay suficientes, completa con las siguientes
 *    más importantes del histórico reciente (nunca fechas futuras).
 * El resultado se devuelve ordenado por importancia.
 */
export function selectWidgetStories(
  articles: NewsArticle[],
  now: Date = new Date(),
  limit: number = WIDGET_TOP_LIMIT,
): NewsArticle[] {
  const max = Math.max(1, Math.floor(limit));
  const nowMs = now.getTime();
  const eligible = articles.filter((article) => {
    const published = Date.parse(article.fecha_publicacion);
    return Number.isFinite(published) && published <= nowMs;
  });
  const ranked = uniqueStories([...eligible].sort(compareImportance));

  const dayCutoff = nowMs - DAY_MS;
  const recent = ranked.filter((article) => Date.parse(article.fecha_publicacion) >= dayCutoff);
  const picked: NewsArticle[] = recent.slice(0, max);
  const seen = new Set(picked.map((article) => article.id));

  if (picked.length < max) {
    for (const article of ranked) {
      if (picked.length >= max) break;
      if (seen.has(article.id)) continue;
      picked.push(article);
      seen.add(article.id);
    }
  }

  picked.sort(compareImportance);
  return picked.slice(0, max);
}

/** Construye el JSON que consume el widget de Android. */
export function buildWidgetPayload(
  articles: NewsArticle[],
  options: BuildWidgetOptions = {},
): WidgetPayload {
  const now = options.now ?? new Date();
  const limit = options.limit ?? WIDGET_TOP_LIMIT;
  const origin = (options.siteOrigin ?? DEFAULT_SITE_ORIGIN).replace(/\/+$/, "");
  const basePath = (options.basePath ?? "").replace(/\/+$/, "");
  const stories = selectWidgetStories(articles, now, limit);

  return {
    generatedAt: now.toISOString(),
    editionUpdatedAt: options.editionUpdatedAt ?? "",
    limit,
    items: stories.map((article) => ({
      id: article.id,
      titulo_es: article.titulo_es,
      resumen_es: article.resumen_es,
      fuente: article.fuente,
      relevancia: article.relevancia,
      categoria: article.categoria,
      pais: { codigo: article.pais.codigo, nombre: article.pais.nombre },
      fecha_publicacion: article.fecha_publicacion,
      url: `${origin}${basePath}/?noticia=${encodeURIComponent(article.id)}`,
    })),
  };
}
