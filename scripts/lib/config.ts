export interface FeedSource {
  id: string;
  name: string;
  url: string;
  /** Idioma principal del feed; solo informativo. */
  language: "en" | "es";
  /** Medio u organismo que publica el feed. */
  kind: "medio" | "organismo";
  /**
   * Filtro opcional para secciones generalistas: solo pasan las entradas cuyo
   * titular o extracto encajan con temas de ciberseguridad. Sin bandera `g`
   * para que `test()` sea siempre determinista.
   */
  relevant?: RegExp;
  /**
   * Si es `true`, `relevant` se aplica solo al titular. Útil en feeds generales
   * donde el extracto contiene términos genéricos que generarían falsos positivos.
   */
  titleOnly?: boolean;
  /**
   * Límite opcional de entradas más recientes a revisar en este feed; si no se
   * indica se usa `MAX_ITEMS_PER_FEED`. Las secciones españolas lo suben para
   * no perder de vista la oleada completa de incidentes de la última semana.
   */
  maxItems?: number;
}

/**
 * Términos que delatan una noticia de ciberseguridad en un feed generalista
 * (español o inglés). Se aplica sobre titular + extracto antes de llamar al LLM.
 */
export const CYBER_KEYWORDS =
  /ciber|hacke|hacker|brecha|filtraci|ransomware|vulnerab|exploit|zero[- ]day|phishing|smishing|vishing|estafa|fraude|malware|troyano|spyware|robo de datos|datos personales|credencial|contraseñ|2FA|doble factor|seguridad|parche|ataque|atacante|infostealer|suplantaci|spoofing|DDoS|botnet|backdoor|intrusi|vulneraci|incidente de seguridad|CVE-\d{4}/i;

/**
 * Filtro estricto para titulares de feeds generales (política, sociedad…),
 * donde términos amplios como «ataque», «seguridad» o «estafa» aparecen en
 * noticias no relacionadas con ciberseguridad.
 */
export const HEADLINE_CYBER_KEYWORDS =
  /ciberataque|ciberataques|ciberdelinc|cibercriminal|ciberespionaje|ciberdefensa|ciberseguridad|hacke|hacker|ransomware|phishing|smishing|vishing|malware|troyano|spyware|infostealer|zero[- ]day|vulnerabilidad|CVE-\d{4}|brecha de (?:datos|seguridad)|fuga de datos|filtraci[oó]n de datos|robo de datos|robo de credenciales|credenciales|contraseñ|acceso il[ií]cito|acceso no autorizado a (?:datos|sistemas)|sistemas inform[aá]ticos|delitos? inform[aá]ticos?|seguridad inform[aá]tica|inteligencia artificial ofensiva|suplantaci[oó]n de identidad|DDoS|botnet|backdoor|parche de seguridad|actualizaci[oó]n de seguridad/i;

/**
 * Fuentes RSS/Atom consultadas en cada ejecución. Los nombres se usan como
 * `fuente` en data/news.json y como filtro en la portada.
 *
 * Las ocho primeras son las fuentes internacionales e institucionales
 * obligatorias; las cinco últimas aportan cobertura española (olas de
 * ciberataques a servicios locales, detenciones y cobertura política,
 * INCIBE, AEPD, etc.).
 */
export const FEEDS: FeedSource[] = [
  {
    id: "thehackernews",
    name: "The Hacker News",
    url: "https://feeds.feedburner.com/TheHackersNews",
    language: "en",
    kind: "medio",
  },
  {
    id: "bleepingcomputer",
    name: "BleepingComputer",
    url: "https://www.bleepingcomputer.com/feed/",
    language: "en",
    kind: "medio",
  },
  {
    id: "krebs",
    name: "Krebs on Security",
    url: "https://krebsonsecurity.com/feed/",
    language: "en",
    kind: "medio",
  },
  {
    id: "darkreading",
    name: "Dark Reading",
    url: "https://www.darkreading.com/rss.xml",
    language: "en",
    kind: "medio",
  },
  {
    id: "therecord",
    name: "The Record",
    url: "https://therecord.media/feed",
    language: "en",
    kind: "medio",
  },
  {
    id: "securityweek",
    name: "SecurityWeek",
    url: "https://www.securityweek.com/feed/",
    language: "en",
    kind: "medio",
  },
  {
    id: "cisa",
    name: "CISA Advisories",
    url: "https://www.cisa.gov/cybersecurity-advisories/all.xml",
    language: "en",
    kind: "organismo",
  },
  {
    id: "incibe",
    name: "INCIBE-CERT",
    url: "https://www.incibe.es/incibe-cert/alerta-temprana/avisos/feed",
    language: "es",
    kind: "organismo",
  },
  // --- Cobertura española ------------------------------------------------
  {
    id: "20minutos",
    name: "20minutos Ciberseguridad",
    url: "https://www.20minutos.es/rss/tecnologia/ciberseguridad/",
    language: "es",
    kind: "medio",
    // La sección publica ~25 notas por semana: se revisan todas para capturar
    // la oleada de ataques (DGT, Chollometro, GLS, Redsys, Aena…).
    maxItems: 30,
  },
  {
    id: "computerhoy",
    name: "ComputerHoy Ciberseguridad",
    url: "https://computerhoy.20minutos.es/rss/ciberseguridad/",
    language: "es",
    kind: "medio",
    // Sección española especializada en ciberseguridad; cubre detenciones y
    // sucesos que no siempre llegan a los feeds de tecnología generalistas.
    maxItems: 20,
  },
  {
    id: "redeszone",
    name: "RedesZone",
    url: "https://www.redeszone.net/feed/",
    language: "es",
    kind: "medio",
    relevant: CYBER_KEYWORDS,
    maxItems: 20,
  },
  {
    id: "eldiario",
    name: "elDiario.es",
    // Feed general (no solo Tecnología): las detenciones, la política y los
    // sucesos relacionados con ciberataques suelen publicarse en Política,
    // España, Cataluña o Motor. Se filtra por titular con términos estrictos
    // para no colar noticias generales que solo contienen «ataque» o «seguridad».
    url: "https://www.eldiario.es/rss/",
    language: "es",
    kind: "medio",
    relevant: HEADLINE_CYBER_KEYWORDS,
    titleOnly: true,
    maxItems: 100,
  },
  {
    id: "hackplayers",
    name: "Hackplayers",
    url: "https://www.hackplayers.com/feeds/posts/default",
    language: "es",
    kind: "medio",
  },
];

export type LlmProvider = "gemini" | "openai";

export interface IngestConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
  batchSize: number;
  maxNewPerRun: number;
  maxItemsPerFeed: number;
  maxAgeDays: number;
  /** Días que se conservan las noticias reales en data/news.json antes de caducar. */
  retentionDays: number;
  feedTimeoutMs: number;
  feedRetries: number;
  llmTimeoutMs: number;
  llmMaxRetries: number;
  llmRetryBaseDelayMs: number;
  llmMaxRetryDelayMs: number;
  dedupeThreshold: number;
  dataFile: string;
  /** true si se ejecuta sin clave (solo diagnóstico). */
  dryRun: boolean;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const DEFAULTS = {
  gemini: {
    model: "gemini-3.5-flash-lite",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  openai: {
    model: "gpt-4o-mini",
    baseUrl: "https://api.openai.com/v1",
  },
} as const;

type Env = Record<string, string | undefined>;

function readString(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

function readNumber(
  env: Env,
  name: string,
  fallback: number,
  options: { min?: number; max?: number; integer?: boolean } = {},
): number {
  const raw = readString(env, name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new ConfigError(`${name} debe ser un número válido (recibido: "${raw}").`);
  }
  const min = options.min ?? 0;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  if (value < min || value > max) {
    throw new ConfigError(`${name} debe estar entre ${min} y ${max} (recibido: ${value}).`);
  }
  return options.integer ? Math.round(value) : value;
}

export interface LoadConfigOptions {
  env?: Env;
  dryRun?: boolean;
  requireApiKey?: boolean;
  cwd?: string;
}

/**
 * Lee y valida la configuración desde variables de entorno.
 * Lanza ConfigError con un mensaje accionable ante valores inválidos.
 */
export function loadConfig(options: LoadConfigOptions = {}): IngestConfig {
  const env = options.env ?? process.env;
  const dryRun = options.dryRun ?? false;
  const requireApiKey = options.requireApiKey ?? !dryRun;
  const cwd = options.cwd ?? process.cwd();

  const providerRaw = (readString(env, "LLM_PROVIDER") ?? "gemini").toLowerCase();
  if (providerRaw !== "gemini" && providerRaw !== "openai") {
    throw new ConfigError(
      `LLM_PROVIDER no es válido ("${providerRaw}"). Usa "gemini" u "openai" (compatible con OpenAI).`,
    );
  }
  const provider: LlmProvider = providerRaw;

  const apiKey = readString(env, "LLM_API_KEY") ?? "";
  if (requireApiKey && !apiKey) {
    throw new ConfigError(
      "Falta LLM_API_KEY. Copia .env.example a .env y añade tu clave, o ejecuta `npm run ingest:dry` para probar los feeds sin IA.",
    );
  }

  const defaultModel = DEFAULTS[provider].model;
  const defaultBaseUrl = DEFAULTS[provider].baseUrl;
  const model = readString(env, "LLM_MODEL") ?? defaultModel;
  const baseUrl = (readString(env, "LLM_BASE_URL") ?? defaultBaseUrl).replace(/\/+$/, "");

  const config: IngestConfig = {
    provider,
    apiKey,
    model,
    baseUrl,
    batchSize: readNumber(env, "LLM_BATCH_SIZE", 8, { min: 1, max: 25, integer: true }),
    maxNewPerRun: readNumber(env, "MAX_NEW_PER_RUN", 40, { min: 1, max: 500, integer: true }),
    maxItemsPerFeed: readNumber(env, "MAX_ITEMS_PER_FEED", 12, { min: 1, max: 100, integer: true }),
    maxAgeDays: readNumber(env, "MAX_AGE_DAYS", 21, { min: 1, max: 365, integer: true }),
    retentionDays: readNumber(env, "RETENTION_DAYS", 365, { min: 1, max: 3650, integer: true }),
    feedTimeoutMs: readNumber(env, "FEED_TIMEOUT_MS", 15_000, { min: 1_000, max: 120_000, integer: true }),
    feedRetries: readNumber(env, "FEED_RETRIES", 1, { min: 0, max: 5, integer: true }),
    llmTimeoutMs: readNumber(env, "LLM_TIMEOUT_MS", 90_000, { min: 5_000, max: 600_000, integer: true }),
    llmMaxRetries: readNumber(env, "LLM_MAX_RETRIES", 4, { min: 0, max: 10, integer: true }),
    llmRetryBaseDelayMs: readNumber(env, "LLM_RETRY_BASE_DELAY_MS", 1_000, { min: 0, max: 60_000, integer: true }),
    llmMaxRetryDelayMs: readNumber(env, "LLM_MAX_RETRY_DELAY_MS", 30_000, { min: 0, max: 300_000, integer: true }),
    dedupeThreshold: readNumber(env, "TITLE_SIMILARITY_THRESHOLD", 0.75, { min: 0.3, max: 1 }),
    dataFile: readString(env, "NEWS_DATA_FILE") ?? `${cwd.replace(/[\\/]+$/, "")}/data/news.json`,
    dryRun,
  };

  return config;
}
