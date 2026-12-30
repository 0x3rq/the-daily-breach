import { createHash } from "node:crypto";

/**
 * Normaliza una URL para usarla como clave de deduplicación:
 * - minúsculas en esquema y host, sin `www.`, sin puerto por defecto
 * - sin fragmento, sin barra final y con http(s) unificados en https
 * - sin parámetros de seguimiento (utm_*, fbclid, gclid, etc.)
 * - parámetros restantes ordenados alfabéticamente
 * La URL original que se muestra al lector nunca se modifica.
 */
export function normalizeUrl(rawUrl: string): string {
  const raw = rawUrl.trim();
  if (!raw) return "";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw.toLowerCase().replace(/\/+$/, "");
  }

  url.protocol = url.protocol === "http:" ? "https:" : url.protocol.toLowerCase();
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  if (url.port === "80" || url.port === "443") url.port = "";
  url.hash = "";

  const kept: Array<[string, string]> = [];
  for (const [key, value] of url.searchParams.entries()) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_")) continue;
    if (TRACKING_PARAMS.has(lower)) continue;
    kept.push([key, value]);
  }
  kept.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  url.search = "";
  for (const [key, value] of kept) url.searchParams.append(key, value);

  let pathname = url.pathname.replace(/\/+$/, "");
  // Algunas webs sirven una versión AMP con el mismo contenido.
  pathname = pathname.replace(/\/amp$/i, "");
  url.pathname = pathname || "/";

  return url.toString();
}

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "yclid",
  "mkt_tok",
  "_ga",
  "_gl",
  "ref_src",
  "ref_url",
  "cmpid",
  "smid",
]);

/**
 * Minúsculas, sin acentos, sin sufijos de medio (" | The Hacker News") y con
 * puntuación convertida en espacios. Se usa para comparar titulares.
 */
export function normalizeTitle(title: string): string {
  let text = title
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, " and ")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  // Elimina sufijos habituales del nombre del medio: "Titular | The Hacker News".
  text = text.replace(
    /\s+(?:\||-|–|—|·)\s+(?:the hacker news|bleepingcomputer|krebs on security|dark reading|the record|securityweek|cisa(?: advisories)?|incibe(?:-cert)?)\s*$/i,
    "",
  );

  return text
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set([
  // inglés
  "a", "an", "and", "are", "as", "at", "be", "been", "by", "for", "from", "has", "have", "in", "into",
  "is", "it", "its", "new", "of", "on", "or", "over", "that", "the", "their", "this", "to", "was", "were",
  "with", "will", "after", "about", "amid", "than", "then", "they", "you", "your", "our", "not", "but",
  "more", "most", "also", "s", "u",
  // español
  "al", "algo", "como", "con", "de", "del", "el", "en", "entre", "es", "esa", "ese", "eso", "esta", "este",
  "esto", "ha", "han", "la", "las", "lo", "los", "mas", "más", "o", "para", "pero", "por", "que", "se",
  "sin", "sobre", "son", "su", "sus", "tras", "u", "un", "una", "unas", "unos", "y", "ya",
]);

/** Formas verbales frecuentes que el stem ligero no unifica por sí solo. */
const TOKEN_ALIASES: Record<string, string> = {
  indicted: "indict",
  indictment: "indict",
  indictments: "indict",
  charged: "charge",
  charges: "charge",
  charging: "charge",
  exploited: "exploit",
  exploitation: "exploit",
  exploiting: "exploit",
  exploits: "exploit",
  patched: "patch",
  patching: "patch",
  fixed: "fix",
  fixes: "fix",
  fixing: "fix",
  resolved: "resolve",
  resolves: "resolve",
  resolving: "resolve",
  hacked: "hack",
  hacking: "hack",
  hacks: "hack",
  attacking: "attack",
  attacked: "attack",
  vulnerabilities: "vulnerability",
  businesses: "business",
  viruses: "virus",
  breaches: "breach",
  breach: "breach",
};

/** Sufijo nominal muy ligero: "patches"→"patch", "services"→"service", "flaws"→"flaw". */
function stem(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.length > 4 && /(?:ss|x|z|ch|sh)es$/.test(token)) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !/(?:ss|us|is)$/.test(token)) return token.slice(0, -1);
  return token;
}

function normalizeToken(raw: string): string {
  if (NUMBER_WORDS[raw]) return NUMBER_WORDS[raw];
  const aliased = TOKEN_ALIASES[raw] ?? raw;
  return TOKEN_ALIASES[aliased] ? aliased : stem(aliased);
}

/** Conjunto de tokens significativos de un titular, sin stopwords. */
export function titleTokens(title: string): Set<string> {
  const normalized = normalizeTitle(title);
  const tokens = new Set<string>();
  for (const raw of normalized.split(" ")) {
    if (!raw || STOPWORDS.has(raw)) continue;
    const token = normalizeToken(raw);
    if (token.length >= 2 || /^\d+(?:\.\d+)?$/.test(token)) tokens.add(token);
  }
  return tokens;
}

/**
 * Palabras de significado genérico en una noticia de ciberseguridad. No sirven
 * para decidir si dos titulares hablan del mismo caso; los nombres propios,
 * productos, plataformas, cifras y CVE sí son informativos.
 */
const GENERIC_TOKENS = new Set([
  "vulnerability", "flaw", "bug", "issue", "error", "patch", "fix", "update", "critical",
  "high", "severe", "urgent", "warn", "warning", "advisory", "exploit", "active", "actively", "attack",
  "attacker", "hack", "cyberattack", "cyber", "security", "incident", "breach", "data", "leak", "leaked",
  "expose", "exposed", "exposure", "million", "billion", "user", "company", "report", "add", "catalog",
  "known", "cisa", "fbi", "nsa", "agency", "government", "official", "risk", "threat", "vulnerable",
  "affected", "affect", "impact", "malware", "ransomware", "phishing", "ddos", "spyware", "backdoor",
  "botnet", "campaign", "group", "gang", "operation", "target", "targeted", "record", "records", "customer",
  "customers", "system", "network", "server", "software", "platform", "service", "services",
  "cve", "remote", "code", "execution", "rce", "privilege", "escalation", "authentication", "bypass",
  "wake", "wakes", "confirm", "confirms", "say", "says", "find", "finds", "found", "investigate",
  "investigating", "probe", "probes", "online", "digital", "tech",
  "technology", "internet", "web", "website", "app", "application", "file", "files", "account", "accounts",
  "password", "passwords", "credential", "credentials", "access", "using", "used", "via", "against",
]);

export function isInformativeToken(token: string): boolean {
  return !GENERIC_TOKENS.has(token);
}

function extractCves(title: string): Set<string> {
  const matches = title.toUpperCase().match(/CVE-\d{4}-\d{4,7}/g) ?? [];
  return new Set(matches);
}

const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  ten: "10", eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16",
  seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20", thirty: "30", forty: "40", fifty: "50",
  sixty: "60", seventy: "70", eighty: "80", ninety: "90", hundred: "100", thousand: "1000", million: "1000000",
  billion: "1000000000",
};

/** Cantidades numéricas de un titular (sin contar año/número de CVE). */
function extractQuantities(title: string): Set<string> {
  const cleaned = normalizeTitle(title).replace(/\bcve \d{4} \d{4,7}\b/g, " ");
  const quantities = new Set<string>();
  for (const token of cleaned.split(" ")) {
    if (!token) continue;
    if (/^\d+(?:\.\d+)?$/.test(token)) {
      const value = Number(token);
      if (Number.isFinite(value)) quantities.add(String(value));
    } else if (NUMBER_WORDS[token]) {
      quantities.add(NUMBER_WORDS[token]);
    }
  }
  return quantities;
}

function disjoint(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  for (const value of a) if (b.has(value)) return false;
  return true;
}

interface IndexedTitle {
  normalized: string;
  tokens: Set<string>;
  informative: Set<string>;
  cves: Set<string>;
  quantities: Set<string>;
}

export interface DedupeEntryInput {
  url: string;
  title: string;
  demo?: boolean;
  /** Referencia opcional del llamador (por ejemplo el id de la noticia guardada). */
  ref?: string;
}

export interface DedupeMatch {
  url: string;
  ref?: string;
}

function indexTitle(raw: string): IndexedTitle {
  const tokens = titleTokens(raw);
  const informative = new Set<string>();
  for (const token of tokens) if (isInformativeToken(token)) informative.add(token);
  return {
    normalized: normalizeTitle(raw),
    tokens,
    informative,
    cves: extractCves(raw),
    quantities: extractQuantities(raw),
  };
}

/**
 * Similitud de Jaccard entre los tokens significativos de dos titulares.
 * Se expone para pruebas y diagnóstico; el índice aplica además reglas de
 * contención y descarta conflictos de CVE o de cantidades.
 */
export function titleSimilarity(a: string, b: string): number {
  const left = titleTokens(a);
  const right = titleTokens(b);
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

/**
 * Índice de deduplicación por URL normalizada y por similitud de titular.
 *
 * Dos titulares se consideran la misma noticia si:
 *  1. Su Jaccard de tokens (sin stopwords) alcanza el umbral configurado, o
 *  2. El titular más corto está contenido en el otro (cobertura ≥ 60 %, al
 *     menos 3 tokens en común y ≥ 3 de ellos informativos: entidad, producto,
 *     plataforma, cifra o CVE).
 * Nunca se fusionan si ambos citan CVEs distintos o cantidades excluyentes
 * ("CISA añade dos fallos" vs "CISA añade tres fallos").
 */
export class DedupeIndex {
  private readonly urls = new Set<string>();
  private readonly entries: Array<{ title: IndexedTitle; urlKey: string; ref?: string }> = [];

  constructor(entries: DedupeEntryInput[] = [], private readonly threshold = 0.75) {
    for (const entry of entries) {
      if (entry.demo) continue;
      this.add(entry.url, entry.title, entry.ref);
    }
  }

  add(url: string, title: string, ref?: string): void {
    const urlKey = normalizeUrl(url);
    if (urlKey) this.urls.add(urlKey);
    const indexed = indexTitle(title);
    if (indexed.tokens.size > 0) this.entries.push({ title: indexed, urlKey, ref });
  }

  hasUrl(url: string): boolean {
    const key = normalizeUrl(url);
    return key !== "" && this.urls.has(key);
  }

  findSimilarTitleMatch(title: string): DedupeMatch | null {
    const incoming = indexTitle(title);
    if (!incoming.normalized || incoming.tokens.size === 0) return null;

    for (const entry of this.entries) {
      const candidate = entry.title;
      if (candidate.normalized === incoming.normalized) return { url: entry.urlKey, ref: entry.ref };
      if (disjoint(candidate.cves, incoming.cves)) continue;
      if (disjoint(candidate.quantities, incoming.quantities)) continue;

      let intersection = 0;
      for (const token of incoming.tokens) if (candidate.tokens.has(token)) intersection += 1;
      if (intersection === 0) continue;

      const union = incoming.tokens.size + candidate.tokens.size - intersection;
      const jaccard = intersection / union;
      if (jaccard >= this.threshold) return { url: entry.urlKey, ref: entry.ref };

      // Segunda regla: titular corto prácticamente contenido en el otro,
      // siempre que lo compartido incluya al menos dos tokens informativos.
      const smaller = Math.min(incoming.tokens.size, candidate.tokens.size);
      const overlap = intersection / smaller;
      if (overlap >= 0.6 && intersection >= 3) {
        let sharedInformative = 0;
        for (const token of incoming.informative) if (candidate.informative.has(token)) sharedInformative += 1;
        if (sharedInformative >= 3) return { url: entry.urlKey, ref: entry.ref };
      }
    }
    return null;
  }

  findSimilarTitle(title: string): boolean {
    return this.findSimilarTitleMatch(title) !== null;
  }

  /** true si la URL ya existe o el titular es sospechosamente parecido a otro. */
  isDuplicate(url: string, title: string): boolean {
    return this.hasUrl(url) || this.findSimilarTitle(title);
  }
}

/** ID estable y determinista derivado de la URL canónica. */
export function articleId(url: string): string {
  const hash = createHash("sha256").update(normalizeUrl(url)).digest("hex").slice(0, 16);
  return `n_${hash}`;
}
