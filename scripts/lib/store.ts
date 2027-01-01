import { promises as fs } from "node:fs";
import path from "node:path";
import { type NewsArticle, type NewsData, type NewsSource, type Relevance } from "../../src/types/news";
import { normalizeUrl } from "./dedupe";
import { NewsArticleSchema, NewsDataSchema } from "./schemas";

export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreError";
  }
}

export function emptyStore(): NewsData {
  return {
    version: 1,
    lastUpdated: "1970-01-01T00:00:00.000Z",
    esDemo: false,
    articles: [],
  };
}

/**
 * Lee y valida data/news.json. Devuelve null si el archivo no existe.
 * Si el archivo existe pero está corrupto lanza StoreError para no sobrescribir
 * el histórico por accidente.
 */
export async function readStore(filePath: string): Promise<NewsData | null> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new StoreError(`No se pudo leer ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new StoreError(`${filePath} no contiene JSON válido: ${error instanceof Error ? error.message : String(error)}`);
  }

  const result = NewsDataSchema.safeParse(parsed);
  if (!result.success) {
    const detail = result.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || "(raíz)"}: ${issue.message}`)
      .join("; ");
    throw new StoreError(`La estructura de ${filePath} no es válida (${detail}). Se aborta para no sobrescribir el histórico.`);
  }

  return result.data;
}

/** Escritura atómica: archivo temporal en el mismo directorio + rename. */
export async function writeStoreAtomic(filePath: string, data: NewsData): Promise<void> {
  const validated = NewsDataSchema.safeParse(data);
  if (!validated.success) {
    throw new StoreError("Se intentó guardar un histórico con estructura inválida.");
  }

  const directory = path.dirname(filePath);
  await fs.mkdir(directory, { recursive: true });
  const tempPath = path.join(directory, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  const content = `${JSON.stringify(validated.data, null, 2)}\n`;

  try {
    await fs.writeFile(tempPath, content, "utf8");
    await fs.rename(tempPath, filePath);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw new StoreError(`No se pudo guardar ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const RELEVANCE_RANK: Record<Relevance, number> = {
  Crítica: 4,
  Alta: 3,
  Media: 2,
  Informativa: 1,
};

export function compareByDateDesc(a: NewsArticle, b: NewsArticle): number {
  const dateDiff = Date.parse(b.fecha_publicacion) - Date.parse(a.fecha_publicacion);
  if (dateDiff !== 0) return dateDiff;
  const rankDiff = (RELEVANCE_RANK[b.relevancia] ?? 0) - (RELEVANCE_RANK[a.relevancia] ?? 0);
  if (rankDiff !== 0) return rankDiff;
  return a.id.localeCompare(b.id);
}

export interface MergeResult {
  data: NewsData;
  added: NewsArticle[];
  removedDemo: number;
  /** Noticias reales retiradas por superar `retentionDays`. */
  removedExpired: number;
  /** Fuentes nuevas añadidas a noticias ya guardadas (cobertura del mismo incidente). */
  sourcesAdded: number;
  changed: boolean;
}

/** Días que se conservan las noticias reales si no se indica otra cosa. */
export const DEFAULT_RETENTION_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Fuente detectada en una ejecución posterior que amplía un incidente ya guardado. */
export interface SourceAddition {
  articleId: string;
  medio: string;
  url: string;
  titular_original?: string;
  fecha_publicacion?: string;
}

export interface MergeOptions {
  /**
   * Antigüedad máxima (en días) de las noticias reales guardadas. Las que
   * superen ese límite se retiran del histórico aunque no lleguen noticias
   * nuevas. Las noticias de muestra (demo) nunca caducan por esta vía.
   */
  retentionDays?: number;
  /** Coberturas nuevas para noticias ya presentes en el histórico. */
  sourceAdditions?: SourceAddition[];
}

function primarySource(article: NewsArticle): NewsSource {
  return {
    medio: article.fuente,
    url: article.url_original,
    titular_original: article.titulo_original,
    fecha_publicacion: article.fecha_publicacion,
    principal: true,
  };
}

function articleUrlKeys(article: NewsArticle): string[] {
  const urls = new Set<string>();
  const primary = normalizeUrl(article.url_original);
  if (primary) urls.add(primary);
  for (const source of article.fuentes ?? []) {
    const key = normalizeUrl(source.url);
    if (key) urls.add(key);
  }
  return [...urls];
}

function applySourceAdditions(
  articles: NewsArticle[],
  additions: SourceAddition[],
): { articles: NewsArticle[]; added: number } {
  if (additions.length === 0) return { articles, added: 0 };
  const byArticle = new Map<string, SourceAddition[]>();
  for (const addition of additions) {
    const list = byArticle.get(addition.articleId);
    if (list) list.push(addition);
    else byArticle.set(addition.articleId, [addition]);
  }

  let added = 0;
  const updated = articles.map((article) => {
    const candidates = byArticle.get(article.id);
    if (!candidates || candidates.length === 0) return article;

    const fuentes = article.fuentes?.length ? [...article.fuentes] : [primarySource(article)];
    const seen = new Set(fuentes.map((source) => normalizeUrl(source.url)));
    let changed = false;

    for (const candidate of candidates) {
      const key = normalizeUrl(candidate.url);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      fuentes.push({
        medio: candidate.medio,
        url: candidate.url,
        titular_original: candidate.titular_original,
        fecha_publicacion: candidate.fecha_publicacion,
        principal: false,
      });
      added += 1;
      changed = true;
    }

    if (!changed) return article;
    return { ...article, fuentes };
  });

  return { articles: updated, added };
}

/**
 * Incorpora noticias nuevas al histórico sin pisar las anteriores:
 * - Conserva los artículos reales existentes (aunque ya no estén en los feeds)
 *   mientras no superen `retentionDays`; los más antiguos se retiran.
 * - Descarta duplicados por id o por URL normalizada (incluidas las URLs de
 *   todas las fuentes de un incidente agrupado).
 * - Amplía `fuentes` de noticias ya guardadas si llegan coberturas nuevas.
 * - Las noticias de muestra (demo) se retiran en cuanto llega la primera noticia real.
 * - Si no hay noticias nuevas, fuentes nuevas ni caducadas, devuelve el histórico intacto y changed=false.
 */
export function mergeArticles(
  store: NewsData,
  incoming: NewsArticle[],
  now: Date = new Date(),
  options: MergeOptions = {},
): MergeResult {
  const retentionDays = options.retentionDays ?? DEFAULT_RETENTION_DAYS;
  const nowMs = now.getTime() > 0 ? now.getTime() : Date.now();
  const cutoff = nowMs - retentionDays * DAY_MS;
  const isExpired = (article: NewsArticle): boolean => {
    const published = Date.parse(article.fecha_publicacion);
    return Number.isFinite(published) && published < cutoff;
  };

  const demoArticles = store.articles.filter((article) => article.demo);
  const realArticles = store.articles.filter((article) => !article.demo);
  const keptRealRaw = realArticles.filter((article) => !isExpired(article));
  const removedExpired = realArticles.length - keptRealRaw.length;
  const updatedSources = applySourceAdditions(keptRealRaw, options.sourceAdditions ?? []);
  const keptReal = updatedSources.articles;

  const seenIds = new Set(keptReal.map((article) => article.id));
  const seenUrls = new Set<string>();
  for (const article of keptReal) {
    for (const key of articleUrlKeys(article)) seenUrls.add(key);
  }
  const added: NewsArticle[] = [];

  for (const candidate of incoming) {
    const parsed = NewsArticleSchema.safeParse(candidate);
    if (!parsed.success) {
      const detail = parsed.error.issues[0];
      throw new StoreError(`Noticia nueva inválida (${detail?.path.join(".")}: ${detail?.message}).`);
    }
    const article = parsed.data;
    if (article.demo) {
      throw new StoreError("Las noticias de muestra no pueden incorporarse mediante la ingesta real.");
    }
    const urlKeys = articleUrlKeys(article);
    if (seenIds.has(article.id) || urlKeys.some((key) => seenUrls.has(key))) continue;
    seenIds.add(article.id);
    for (const key of urlKeys) seenUrls.add(key);
    added.push(article);
  }

  const removedDemo = added.length > 0 ? demoArticles.length : 0;
  const keptDemos = added.length > 0 ? [] : demoArticles;

  if (added.length === 0 && removedExpired === 0 && updatedSources.added === 0) {
    return { data: store, added: [], removedDemo: 0, removedExpired: 0, sourcesAdded: 0, changed: false };
  }

  const articles = [...keptDemos, ...keptReal, ...added].sort(compareByDateDesc);
  const isoNow = new Date(nowMs).toISOString();

  return {
    data: {
      version: 1,
      lastUpdated: isoNow,
      esDemo: added.length > 0 ? false : keptDemos.length > 0 ? store.esDemo : false,
      articles,
    },
    added,
    removedDemo,
    removedExpired,
    sourcesAdded: updatedSources.added,
    changed: true,
  };
}
