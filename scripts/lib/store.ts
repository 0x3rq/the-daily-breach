import { promises as fs } from "node:fs";
import path from "node:path";
import { type NewsArticle, type NewsData, type Relevance } from "../../src/types/news";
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
  changed: boolean;
}

/**
 * Incorpora noticias nuevas al histórico sin pisar las anteriores:
 * - Conserva todos los artículos reales existentes (aunque ya no estén en los feeds).
 * - Descarta duplicados por id o por URL normalizada.
 * - Las noticias de muestra (demo) se retiran en cuanto llega la primera noticia real.
 * - Si no hay noticias nuevas, devuelve el histórico intacto y changed=false.
 */
export function mergeArticles(store: NewsData, incoming: NewsArticle[], now: Date = new Date()): MergeResult {
  if (incoming.length === 0) {
    return { data: store, added: [], removedDemo: 0, changed: false };
  }

  const removedDemo = store.articles.filter((article) => article.demo).length;
  const base = store.articles.filter((article) => !article.demo);
  const seenIds = new Set(base.map((article) => article.id));
  const seenUrls = new Set(base.map((article) => normalizeUrl(article.url_original)));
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
    const urlKey = normalizeUrl(article.url_original);
    if (seenIds.has(article.id) || seenUrls.has(urlKey)) continue;
    seenIds.add(article.id);
    seenUrls.add(urlKey);
    added.push(article);
  }

  if (added.length === 0) {
    return { data: store, added: [], removedDemo: 0, changed: false };
  }

  const articles = [...base, ...added].sort(compareByDateDesc);
  const futureTimestamp = now.getTime() > 0 ? now.toISOString() : new Date().toISOString();

  return {
    data: {
      version: 1,
      lastUpdated: futureTimestamp,
      esDemo: false,
      articles,
    },
    added,
    removedDemo,
    changed: true,
  };
}
