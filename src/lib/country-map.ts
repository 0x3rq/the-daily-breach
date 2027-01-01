import { CATEGORIES, type Category, type NewsArticle, type Severity } from "../types/news";
import { resolveSeverity } from "./constants";
import { sortArticles } from "./filters";

/** Niveles de intensidad del rojo en el mapa (1 = menos noticias, 5 = más). */
export const HEAT_LEVELS = 5;

export interface CountryStat {
  codigo: string;
  nombre: string;
  total: number;
  bySeverity: Record<Severity, number>;
  byCategory: Array<{ categoria: Category; count: number }>;
  /** Noticias del país (sin informativas), de más reciente a más antigua. */
  articles: NewsArticle[];
  firstDate: string;
  lastDate: string;
}

export interface CountryMapData {
  /** Países con al menos una noticia no informativa, ordenados por total descendente. */
  countries: CountryStat[];
  byCode: Map<string, CountryStat>;
  maxCount: number;
  /** Noticias excluidas por ser informativas. */
  excludedInformativo: number;
  /** Noticias no informativas sin país concreto (por ejemplo, GLOBAL). */
  excludedGlobal: number;
}

/**
 * Escala logarítmica entre 1 y HEAT_LEVELS para que los países con pocas
 * noticias sigan diferenciándose de los que concentran decenas.
 */
export function heatLevel(count: number, maxCount: number): number {
  if (count <= 0) return 0;
  if (maxCount <= 1) return 1;
  const ratio = Math.log1p(count) / Math.log1p(maxCount);
  return Math.min(HEAT_LEVELS, Math.max(1, Math.ceil(ratio * HEAT_LEVELS)));
}

/** Agrupa por país las noticias no informativas para el mapa mundial. */
export function buildCountryMapData(articles: NewsArticle[]): CountryMapData {
  const groups = new Map<
    string,
    { nombre: string; articles: NewsArticle[]; bySeverity: Record<Severity, number> }
  >();
  let excludedInformativo = 0;
  let excludedGlobal = 0;

  for (const article of articles) {
    const severity = resolveSeverity(article);
    if (severity === "Informativo") {
      excludedInformativo += 1;
      continue;
    }

    const codigo = article.pais.codigo.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(codigo)) {
      excludedGlobal += 1;
      continue;
    }

    let group = groups.get(codigo);
    if (!group) {
      group = {
        nombre: article.pais.nombre,
        articles: [],
        bySeverity: { Informativo: 0, Normal: 0, Importante: 0, Crítico: 0 },
      };
      groups.set(codigo, group);
    } else if (group.nombre === codigo && article.pais.nombre !== codigo) {
      group.nombre = article.pais.nombre;
    }
    group.articles.push(article);
    group.bySeverity[severity] += 1;
  }

  const countries: CountryStat[] = [];
  for (const [codigo, group] of groups) {
    const sorted = sortArticles(group.articles, "recientes");
    const categoryCounts = new Map<Category, number>();
    for (const article of sorted) {
      categoryCounts.set(article.categoria, (categoryCounts.get(article.categoria) ?? 0) + 1);
    }
    const byCategory = CATEGORIES.filter((category) => categoryCounts.has(category))
      .map((category) => ({ categoria: category, count: categoryCounts.get(category) ?? 0 }))
      .sort(
        (a, b) =>
          b.count - a.count || CATEGORIES.indexOf(a.categoria) - CATEGORIES.indexOf(b.categoria),
      );

    countries.push({
      codigo,
      nombre: group.nombre,
      total: sorted.length,
      bySeverity: group.bySeverity,
      byCategory,
      articles: sorted,
      firstDate: sorted[sorted.length - 1].fecha_publicacion,
      lastDate: sorted[0].fecha_publicacion,
    });
  }

  countries.sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, "es"));
  const byCode = new Map(countries.map((country) => [country.codigo, country]));

  return {
    countries,
    byCode,
    maxCount: countries[0]?.total ?? 0,
    excludedInformativo,
    excludedGlobal,
  };
}
