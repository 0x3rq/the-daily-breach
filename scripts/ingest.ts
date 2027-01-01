#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import type { FeedArticle, NewsArticle, NewsData } from "../src/types/news";
import { ConfigError, FEEDS, loadConfig, type FeedSource, type IngestConfig } from "./lib/config";
import { articleId, DedupeIndex } from "./lib/dedupe";
import { isFatalLlmError, LlmApiError, summarizeArticles, type ProcessedItem } from "./lib/llm";
import { fetchFeedXml, parseFeed } from "./lib/rss";
import { toNewsArticle } from "./lib/schemas";
import { emptyStore, mergeArticles, readStore, writeStoreAtomic, type SourceAddition } from "./lib/store";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..");
const DAY_MS = 24 * 60 * 60 * 1000;

interface CliOptions {
  dryRun: boolean;
  help: boolean;
}

function parseCliArgs(argv: string[]): CliOptions {
  let dryRun = false;
  let help = false;
  for (const arg of argv) {
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--help" || arg === "-h") help = true;
    else throw new ConfigError(`Opción no reconocida: "${arg}". Usa --help para ver las opciones disponibles.`);
  }
  return { dryRun, help };
}

function printHelp(): void {
  console.log(`The Daily Breach · ingesta de noticias

Uso:
  npm run ingest                 Ejecuta la ingesta real (requiere LLM_API_KEY)
  npm run ingest:dry             Descarga y deduplica feeds sin llamar al LLM ni escribir
  npx tsx scripts/ingest.ts --dry-run
  npx tsx scripts/ingest.ts --help

Variables de entorno principales (ver .env.example):
  LLM_PROVIDER=gemini|openai     Proveedor del LLM (por defecto: gemini)
  LLM_API_KEY=...                Clave de API (obligatoria en ingesta real)
  LLM_MODEL=...                  Modelo a usar
  LLM_BASE_URL=...               Endpoint compatible con OpenAI o base de Gemini
  LLM_BATCH_SIZE=8               Noticias por llamada al LLM
  MAX_NEW_PER_RUN=40             Máximo de noticias nuevas procesadas por ejecución
  MAX_AGE_DAYS=21                Antigüedad máxima de las noticias del feed
  RETENTION_DAYS=365             Días que se conservan las noticias en el histórico
  NEWS_DATA_FILE=data/news.json  Ruta del histórico`);
}

/** Carga .env sin sobrescribir variables ya definidas en el entorno. */
function loadDotEnv(): void {
  const envPath = path.join(PROJECT_ROOT, ".env");
  if (!existsSync(envPath)) return;
  try {
    const parsed = parseEnv(readFileSync(envPath, "utf8"));
    for (const [key, value] of Object.entries(parsed)) {
      if (value !== undefined && process.env[key] === undefined) process.env[key] = value;
    }
  } catch (error) {
    console.warn(`[aviso] No se pudo leer .env: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function log(message: string): void {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

function logWarn(message: string): void {
  console.warn(`[${new Date().toISOString()}] [aviso] ${message}`);
}

interface FeedStat {
  feed: FeedSource;
  ok: boolean;
  error?: string;
  fetched: number;
  considered: number;
  old: number;
  /** Entradas descartadas por el filtro temático de secciones generalistas. */
  offTopic: number;
  duplicates: number;
  candidates: number;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

interface CollectResult {
  candidates: FeedArticle[];
  stats: FeedStat[];
  /** Fuentes adicionales detectadas en esta ejecución para candidatas ya incluidas. */
  attachedSources: Map<string, FeedArticle[]>;
  /** Coberturas nuevas para noticias ya presentes en el histórico. */
  historyCoverage: Map<string, FeedArticle[]>;
}

/**
 * Descarga todos los feeds en paralelo (aislando fallos con allSettled),
 * aplica ventana temporal, límite por feed y deduplicación.
 *
 * Además de descartar duplicados exactos, conserva los enlaces de coberturas
 * del mismo incidente: si una entrada es casi idéntica a otra candidata de esta
 * ejecución se adjunta como fuente de esa noticia; si coincide con una noticia
 * guardada, se añade a sus `fuentes` en lugar de perder el enlace.
 */
async function collectCandidates(
  config: IngestConfig,
  index: DedupeIndex,
  now: Date,
  existingIds: Set<string>,
): Promise<CollectResult> {
  const cutoff = now.getTime() - config.maxAgeDays * DAY_MS;

  const settled = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const xml = await fetchFeedXml(feed.url, {
        timeoutMs: config.feedTimeoutMs,
        retries: config.feedRetries,
        retryDelayMs: 500,
      });
      return { feed, parsed: parseFeed(xml, feed.url) };
    }),
  );

  const stats: FeedStat[] = [];
  const candidates: FeedArticle[] = [];
  const attachedSources = new Map<string, FeedArticle[]>();
  const historyCoverage = new Map<string, FeedArticle[]>();
  /** id de candidata o cobertura actual -> id de la candidata principal en esta ejecución. */
  const sourceToPrimary = new Map<string, string>();

  for (let feedIndex = 0; feedIndex < FEEDS.length; feedIndex += 1) {
    const feed = FEEDS[feedIndex];
    const outcome = settled[feedIndex];
    const stat: FeedStat = { feed, ok: false, fetched: 0, considered: 0, old: 0, offTopic: 0, duplicates: 0, candidates: 0 };
    stats.push(stat);

    if (outcome.status === "rejected") {
      stat.error = errorMessage(outcome.reason);
      continue;
    }

    stat.ok = true;
    const items = outcome.value.parsed.items;
    stat.fetched = items.length;

    const timestampOf = (value: string | null): number => {
      if (!value) return now.getTime();
      const parsed = Date.parse(value);
      return Number.isNaN(parsed) ? now.getTime() : parsed;
    };

    const newest = [...items]
      .sort((a, b) => timestampOf(b.publishedAt) - timestampOf(a.publishedAt))
      .slice(0, feed.maxItems ?? config.maxItemsPerFeed);
    stat.considered = newest.length;

    for (const item of newest) {
      const publishedAt = item.publishedAt ?? now.toISOString();
      if (Date.parse(publishedAt) < cutoff) {
        stat.old += 1;
        continue;
      }
      if (item.title.length < 8) continue;

      // En secciones generalistas solo interesan las noticias de ciberseguridad.
      if (feed.relevant && !feed.relevant.test(feed.titleOnly ? item.title : `${item.title}\n${item.summary}`)) {
        stat.offTopic += 1;
        continue;
      }

      if (index.hasUrl(item.url)) {
        stat.duplicates += 1;
        continue;
      }

      const article: FeedArticle = {
        id: articleId(item.url),
        titulo_original: item.title,
        url_original: item.url,
        fuente: feed.name,
        fecha_publicacion: new Date(publishedAt).toISOString(),
        extracto_original: item.summary,
      };

      const match = index.findSimilarTitleMatch(item.title);
      if (match) {
        stat.duplicates += 1;
        if (match.ref && sourceToPrimary.has(match.ref)) {
          const primaryId = sourceToPrimary.get(match.ref)!;
          const list = attachedSources.get(primaryId);
          if (list) list.push(article);
          else attachedSources.set(primaryId, [article]);
          index.add(item.url, item.title, article.id);
          sourceToPrimary.set(article.id, primaryId);
          continue;
        }
        if (match.ref && existingIds.has(match.ref)) {
          const list = historyCoverage.get(match.ref);
          if (list) list.push(article);
          else historyCoverage.set(match.ref, [article]);
          index.add(item.url, item.title, match.ref);
          continue;
        }
        continue;
      }

      // Añadimos al índice en el acto para deduplicar también dentro de esta ejecución.
      index.add(item.url, item.title, article.id);
      sourceToPrimary.set(article.id, article.id);
      candidates.push(article);
      stat.candidates += 1;
    }
  }

  // Los feeds ya vienen ordenados por fecha; reordenamos el conjunto por si acaso.
  candidates.sort((a, b) => Date.parse(b.fecha_publicacion) - Date.parse(a.fecha_publicacion));
  return { candidates, stats, attachedSources, historyCoverage };
}

function printStats(stats: FeedStat[], candidates: FeedArticle[], config: IngestConfig, deferred: number): void {
  log("Resumen de fuentes:");
  for (const stat of stats) {
    if (stat.ok) {
      log(
        `  ✓ ${stat.feed.name}: ${stat.fetched} entradas, ${stat.candidates} nuevas, ${stat.duplicates} duplicadas, ${stat.old} fuera de ventana (${config.maxAgeDays} días; se revisan las ${stat.considered} más recientes).${stat.offTopic > 0 ? ` ${stat.offTopic} descartadas por no ser de ciberseguridad.` : ""}`,
      );
    } else {
      logWarn(`  ✗ ${stat.feed.name}: ${stat.error ?? "error desconocido"}`);
    }
  }
  const failedFeeds = stats.filter((stat) => !stat.ok).length;
  log(
    `Feeds correctos: ${stats.length - failedFeeds}/${stats.length}. Noticias candidatas tras deduplicar: ${candidates.length}.`,
  );
  if (deferred > 0) {
    log(
      `Se procesarán ${config.maxNewPerRun} ahora; ${deferred} quedan en cola para las próximas ejecuciones (MAX_NEW_PER_RUN=${config.maxNewPerRun}).`,
    );
  }
}

function printDryRun(candidates: FeedArticle[], toProcess: FeedArticle[]): void {
  console.log("");
  log(`[DRY-RUN] ${candidates.length} noticias nuevas detectadas. No se ha llamado al LLM ni modificado data/news.json.`);
  for (const [index, article] of toProcess.entries()) {
    console.log(
      `${String(index + 1).padStart(3, " ")}. [${article.fuente}] ${article.fecha_publicacion.slice(0, 16).replace("T", " ")} UTC — ${article.titulo_original}`,
    );
  }
  if (toProcess.length === 0) {
    console.log("     (No hay noticias nuevas que coincidan con los filtros actuales).");
  }
}

async function run(): Promise<number> {
  loadDotEnv();
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    return 0;
  }

  const config = loadConfig({
    env: process.env,
    dryRun: cli.dryRun,
    requireApiKey: !cli.dryRun,
    cwd: PROJECT_ROOT,
  });

  const now = new Date();
  log(
    `Inicio de ingesta${cli.dryRun ? " (dry-run)" : ""} · proveedor=${config.provider} · modelo=${config.provider === "openai" || !cli.dryRun ? config.model : "no usado"} · lote=${config.batchSize} · umbral similitud=${config.dedupeThreshold}`,
  );

  const existing = await readStore(config.dataFile);
  if (existing === null) {
    log(`No existe ${config.dataFile}; se creará con las primeras noticias reales.`);
  } else {
    log(
      `Histórico cargado: ${existing.articles.length} noticias${existing.esDemo ? " (edición de muestra)" : ""}; última actualización: ${existing.lastUpdated}.`,
    );
  }

  const existingArticles = existing?.articles ?? [];
  const indexEntries = existingArticles.flatMap((article) => {
    const entries = [
      { url: article.url_original, title: article.titulo_original, demo: article.demo, ref: article.id },
    ];
    for (const source of article.fuentes ?? []) {
      if (source.url === article.url_original) continue;
      entries.push({
        url: source.url,
        title: source.titular_original ?? article.titulo_original,
        demo: article.demo,
        ref: article.id,
      });
    }
    return entries;
  });
  const index = new DedupeIndex(indexEntries, config.dedupeThreshold);
  const existingIds = new Set(existingArticles.filter((article) => !article.demo).map((article) => article.id));

  const { candidates, stats, attachedSources, historyCoverage } = await collectCandidates(
    config,
    index,
    now,
    existingIds,
  );
  const sourceAdditions: SourceAddition[] = [];
  for (const [articleId, sources] of historyCoverage) {
    for (const source of sources) {
      sourceAdditions.push({
        articleId,
        medio: source.fuente,
        url: source.url_original,
        titular_original: source.titulo_original,
        fecha_publicacion: source.fecha_publicacion,
      });
    }
  }
  const toProcess = candidates.slice(0, config.maxNewPerRun);
  const deferred = Math.max(0, candidates.length - toProcess.length);
  printStats(stats, candidates, config, deferred);

  const successfulFeeds = stats.filter((stat) => stat.ok).length;
  if (successfulFeeds === 0) {
    logWarn("Todos los feeds fallaron. No se modifica el histórico.");
    return 1;
  }

  if (cli.dryRun) {
    printDryRun(candidates, toProcess);
    return 0;
  }

  const expandSources = (item: ProcessedItem): FeedArticle[] => {
    const ordered: FeedArticle[] = [];
    const seenIds = new Set<string>();
    const add = (source: FeedArticle) => {
      if (seenIds.has(source.id)) return;
      seenIds.add(source.id);
      ordered.push(source);
    };
    add(item.input);
    for (const source of item.sources) add(source);
    for (const source of item.sources) {
      for (const extra of attachedSources.get(source.id) ?? []) add(extra);
    }
    return ordered;
  };

  if (toProcess.length === 0) {
    // Sin noticias nuevas, pero puede haber fuentes nuevas o noticias caducadas.
    const pruned = mergeArticles(existing ?? emptyStore(), [], new Date(), {
      retentionDays: config.retentionDays,
      sourceAdditions,
    });
    if (pruned.changed) {
      await writeStoreAtomic(config.dataFile, pruned.data);
      const extras: string[] = [];
      if (pruned.sourcesAdded > 0) extras.push(`${pruned.sourcesAdded} fuentes nuevas en noticias existentes`);
      if (pruned.removedExpired > 0) extras.push(`${pruned.removedExpired} noticias caducadas retiradas (más de ${config.retentionDays} días)`);
      log(
        `Sin noticias nuevas; ${extras.join(" y ") || "actualización de metadatos"}. Total histórico: ${pruned.data.articles.length}.`,
      );
      return 0;
    }
    log("Sin noticias nuevas. data/news.json no se modifica.");
    return 0;
  }

  let workingStore: NewsData = existing ?? emptyStore();
  let savedCount = 0;

  try {
    const outcome = await summarizeArticles(toProcess, config, {
      log,
      onItems: async (items) => {
        const ingestedAt = new Date().toISOString();
        const newArticles: NewsArticle[] = items.map((item) =>
          toNewsArticle(item.input, item.ai, ingestedAt, expandSources(item)),
        );
        const merged = mergeArticles(workingStore, newArticles, new Date(), {
          retentionDays: config.retentionDays,
          sourceAdditions,
        });
        if (!merged.changed) return;
        await writeStoreAtomic(config.dataFile, merged.data);
        workingStore = merged.data;
        savedCount += merged.added.length;
        if (merged.removedDemo > 0) {
          log(`Se retiraron ${merged.removedDemo} noticias de muestra al llegar las primeras noticias reales.`);
        }
        if (merged.removedExpired > 0) {
          log(
            `Se retiraron ${merged.removedExpired} noticias caducadas (más de ${config.retentionDays} días).`,
          );
        }
        if (merged.sourcesAdded > 0) {
          log(`Se añadieron ${merged.sourcesAdded} fuentes nuevas a noticias existentes del mismo incidente.`);
        }
        log(
          `Guardadas ${merged.added.length} noticias nuevas en ${path.relative(PROJECT_ROOT, config.dataFile) || config.dataFile} (total histórico: ${merged.data.articles.length}).`,
        );
      },
    });

    if (outcome.failed.length > 0) {
      log(`Noticias no procesadas en esta ejecución: ${outcome.failed.length}.`);
      for (const failure of outcome.failed.slice(0, 10)) {
        logWarn(`  - "${failure.article.titulo_original.slice(0, 90)}": ${failure.reason}`);
      }
      if (outcome.failed.length > 10) logWarn(`  … y ${outcome.failed.length - 10} más.`);
    }
    if (outcome.stopReason) {
      logWarn(
        `Procesamiento detenido por ${outcome.stopReason === "rate_limit" ? "límite de cuota/rate limit" : "error transitorio del proveedor"} tras agotar reintentos: ${outcome.stopMessage ?? ""}. Lo guardado se conserva y el resto se reintentará en la próxima ejecución.`,
      );
    }

    log(`Resultado: ${savedCount} noticias nuevas guardadas de ${toProcess.length} candidatas procesadas en esta ejecución.`);
    if (savedCount === 0) {
      logWarn("No se guardó ninguna noticia nueva; se devuelve código de error para que la ejecución sea visible.");
      return 1;
    }
    return 0;
  } catch (error) {
    if (error instanceof LlmApiError) {
      logWarn(`Error ${isFatalLlmError(error) ? "fatal" : "del proveedor"} del LLM (${error.kind}): ${error.message}`);
    } else {
      logWarn(`Error fatal durante el procesamiento: ${errorMessage(error)}`);
    }
    if (savedCount > 0) {
      logWarn(`Se alcanzaron a guardar ${savedCount} noticias antes del error; el resto queda pendiente.`);
    }
    return 1;
  }
}

run()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    if (error instanceof ConfigError) {
      console.error(`Error de configuración: ${error.message}`);
    } else {
      console.error(`Error inesperado: ${errorMessage(error)}`);
    }
    process.exitCode = 1;
  });
