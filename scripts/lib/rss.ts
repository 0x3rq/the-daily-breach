import { XMLParser, XMLValidator } from "fast-xml-parser";

export interface ParsedFeedItem {
  title: string;
  url: string;
  /** ISO 8601 UTC, o null si el feed no incluye una fecha válida. */
  publishedAt: string | null;
  summary: string;
}

export interface ParsedFeed {
  feedTitle: string;
  items: ParsedFeedItem[];
}

export class FeedFetchError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "FeedFetchError";
  }
}

export class FeedParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeedParseError";
  }
}

const MAX_FEED_BYTES = 5 * 1024 * 1024;
const MAX_SUMMARY_LENGTH = 1200;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: true,
});

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  middot: "·",
  bull: "•",
  copy: "©",
  reg: "®",
  trade: "™",
};

/** Decodifica entidades HTML básicas y numéricas sin depender de librerías externas. */
export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1]?.toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Convierte HTML/entidades en texto plano de una sola línea. */
export function stripHtml(input: string): string {
  const withoutCdata = input.replace(/<!\[CDATA\[|\]\]>/g, " ");
  const decoded = decodeEntities(withoutCdata);
  const withoutTags = decoded
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  return decodeEntities(withoutTags)
    .replace(/\s+([.,;:!?%)\]’'»])/g, "$1")
    .replace(/([¿¡«(\[])\s+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    for (const entry of value) {
      const text = textOf(entry);
      if (text) return text;
    }
    return "";
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["#text", "#cdata", "__cdata", "_"]) {
      if (key in record) {
        const text = textOf(record[key]);
        if (text) return text;
      }
    }
  }
  return "";
}

function toArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function parseDate(value: unknown): Date | null {
  const raw = textOf(value).trim();
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

interface LinkCandidate {
  href: string;
  rel?: string;
  type?: string;
}

function linkCandidates(value: unknown): LinkCandidate[] {
  const result: LinkCandidate[] = [];
  for (const entry of toArray(value)) {
    if (typeof entry === "string") {
      const href = entry.trim();
      if (href) result.push({ href });
      continue;
    }
    if (entry && typeof entry === "object") {
      const record = entry as Record<string, unknown>;
      const href = textOf(record["@_href"]) || textOf(record["#text"]);
      if (href) {
        result.push({
          href: href.trim(),
          rel: textOf(record["@_rel"]).trim().toLowerCase() || undefined,
          type: textOf(record["@_type"]).trim().toLowerCase() || undefined,
        });
      }
    }
  }
  return result;
}

function resolveArticleUrl(candidates: LinkCandidate[], baseUrl: string | undefined): string | null {
  const ranked = [...candidates].sort((a, b) => linkScore(b) - linkScore(a));
  for (const candidate of ranked) {
    const href = candidate.href.replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
    if (!href || href.startsWith("#")) continue;
    try {
      const resolved = baseUrl ? new URL(href, baseUrl) : new URL(href);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
      return resolved.toString();
    } catch {
      // URL inválida: probamos con el siguiente enlace.
    }
  }
  return null;
}

function linkScore(candidate: LinkCandidate): number {
  let score = 0;
  if (!candidate.rel || candidate.rel === "alternate") score += 4;
  if (!candidate.type || candidate.type === "text/html" || candidate.type === "application/xhtml+xml") score += 2;
  if (candidate.rel === "self" || candidate.rel === "enclosure" || candidate.rel === "replies") score -= 5;
  return score;
}

function extractLink(item: Record<string, unknown>, baseUrl: string | undefined): string | null {
  const direct = resolveArticleUrl(linkCandidates(item.link), baseUrl);
  if (direct) return direct;
  // Fallback RSS: <guid isPermaLink="true">https://...</guid>
  const guid = textOf(item.guid).trim();
  if (/^https?:\/\//i.test(guid)) return resolveArticleUrl([{ href: guid }], baseUrl);
  return null;
}

function parseItem(raw: unknown, baseUrl: string | undefined): ParsedFeedItem | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;

  const title = stripHtml(textOf(item.title)).replace(/\s+/g, " ").trim();
  if (!title) return null;

  const url = extractLink(item, baseUrl);
  if (!url) return null;

  const dateCandidates = [
    item.pubDate,
    item.published,
    item["dc:date"],
    item.updated,
    item.date,
    item.created,
    item["dc:created"],
  ];
  let published: Date | null = null;
  for (const candidate of dateCandidates) {
    published = parseDate(candidate);
    if (published) break;
  }

  const rawSummary = textOf(
    item.description ?? item.summary ?? item["content:encoded"] ?? item.content ?? item["media:description"],
  );
  let summary = stripHtml(rawSummary);
  if (summary.length > MAX_SUMMARY_LENGTH) summary = `${summary.slice(0, MAX_SUMMARY_LENGTH - 1).trimEnd()}…`;

  return {
    title,
    url,
    publishedAt: published ? published.toISOString() : null,
    summary,
  };
}

/**
 * Parsea un feed RSS 2.0, RSS 1.0 (RDF) o Atom y devuelve sus entradas.
 * Lanza FeedParseError si el XML está mal formado o no es un feed reconocible.
 */
export function parseFeed(xml: string, feedUrl?: string): ParsedFeed {
  const source = xml.replace(/^\uFEFF/, "").trim();
  if (!source) throw new FeedParseError("El feed está vacío.");

  const validation = XMLValidator.validate(source);
  if (validation !== true) {
    const message = typeof validation === "object" && validation !== null ? validation.err.msg : "XML inválido";
    throw new FeedParseError(`XML mal formado: ${message}`);
  }

  let document: Record<string, unknown>;
  try {
    document = parser.parse(source) as Record<string, unknown>;
  } catch (error) {
    throw new FeedParseError(`No se pudo interpretar el XML: ${error instanceof Error ? error.message : String(error)}`);
  }

  const rssRoot = document.rss as Record<string, unknown> | undefined;
  const rdfRoot = document["rdf:RDF"] as Record<string, unknown> | undefined;
  const atomRoot = document.feed as Record<string, unknown> | undefined;
  const channel = (toArray(rssRoot?.channel)[0] ?? toArray(document.channel)[0]) as Record<string, unknown> | undefined;

  let feedTitle = "";
  let rawItems: unknown[] = [];

  if (channel) {
    feedTitle = stripHtml(textOf(channel.title));
    rawItems = toArray(channel.item);
  } else if (atomRoot) {
    feedTitle = stripHtml(textOf(atomRoot.title));
    rawItems = toArray(atomRoot.entry);
  } else if (rdfRoot) {
    const rdfChannel = toArray(rdfRoot.channel)[0] as Record<string, unknown> | undefined;
    feedTitle = stripHtml(textOf(rdfChannel?.title));
    rawItems = toArray(rdfRoot.item);
  } else {
    throw new FeedParseError("El documento no contiene un feed RSS o Atom reconocible.");
  }

  const items: ParsedFeedItem[] = [];
  for (const rawItem of rawItems) {
    const item = parseItem(rawItem, feedUrl);
    if (item) items.push(item);
  }

  return { feedTitle, items };
}

export interface FetchFeedOptions {
  timeoutMs: number;
  retries: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  retryDelayMs?: number;
  userAgent?: string;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Descarga el XML de un feed con timeout, tamaño máximo y reintentos
 * únicamente para errores transitorios (red, timeout, 408, 425, 429, 5xx).
 */
export async function fetchFeedXml(url: string, options: FetchFeedOptions): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const userAgent =
    options.userAgent ?? "TheDailyBreachBot/1.0 (agregador RSS; +https://github.com/0x3rq/the-daily-breach)";

  let lastError: FeedFetchError | null = null;

  for (let attempt = 0; attempt <= options.retries; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(options.timeoutMs),
        headers: {
          "User-Agent": userAgent,
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
          "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        },
      });

      if (!response.ok) {
        const retryable = [408, 425, 429].includes(response.status) || response.status >= 500;
        throw new FeedFetchError(
          `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`,
          response.status,
          retryable,
        );
      }

      const declaredLength = Number(response.headers.get("content-length") ?? "0");
      if (Number.isFinite(declaredLength) && declaredLength > MAX_FEED_BYTES) {
        throw new FeedFetchError("El feed supera el tamaño máximo permitido (5 MB).", response.status, false);
      }

      const text = await response.text();
      if (text.length > MAX_FEED_BYTES) {
        throw new FeedFetchError("El feed supera el tamaño máximo permitido (5 MB).", response.status, false);
      }
      if (!text.trim()) {
        throw new FeedFetchError("El servidor devolvió una respuesta vacía.", response.status, true);
      }
      return text;
    } catch (error) {
      let wrapped: FeedFetchError;
      if (error instanceof FeedFetchError) {
        wrapped = error;
      } else {
        const name = error instanceof Error ? error.name : "Error";
        const message = error instanceof Error ? error.message : String(error);
        wrapped = new FeedFetchError(`Error de red (${name}: ${message})`, undefined, true);
      }
      lastError = wrapped;
      const canRetry = wrapped.retryable && attempt < options.retries;
      if (!canRetry) throw wrapped;
      await sleep(retryDelayMs * 2 ** attempt);
    }
  }

  throw lastError ?? new FeedFetchError("No se pudo descargar el feed.");
}
