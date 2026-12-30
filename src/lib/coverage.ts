import type { NewsArticle, NewsSource } from "../types/news";

function sourceKey(url: string): string {
  return url.trim().replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
}

/**
 * Devuelve todas las coberturas de una noticia, con la fuente principal
 * siempre en primera posición. Las noticias históricas sin `fuentes` se tratan
 * como una cobertura única para que la web y el widget sigan funcionando.
 */
export function getArticleSources(article: NewsArticle): NewsSource[] {
  const primary: NewsSource = {
    medio: article.fuente,
    url: article.url_original,
    titular_original: article.titulo_original,
    fecha_publicacion: article.fecha_publicacion,
    principal: true,
  };
  const declared = article.fuentes?.length ? article.fuentes : [primary];
  const primaryKey = sourceKey(primary.url);
  const ordered: NewsSource[] = [primary];
  const seen = new Set<string>([primaryKey]);

  for (const source of declared) {
    if (!source?.url) continue;
    const key = sourceKey(source.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ordered.push({ ...source, principal: false });
  }

  return ordered;
}

/** Coberturas distintas de la fuente principal (para el desplegable de la tarjeta). */
export function getOtherSources(article: NewsArticle): NewsSource[] {
  return getArticleSources(article).slice(1);
}
