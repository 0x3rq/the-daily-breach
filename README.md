# The Daily Breach

**A Spanish-language, AI-edited cybersecurity newspaper — rebuilt every two hours and hosted for free.**

[![Live edition](https://img.shields.io/badge/live-0x3rq.github.io%2Fthe--daily--breach-A3231A?style=flat-square)](https://0x3rq.github.io/the-daily-breach/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-171512?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Updated every 2 hours](https://img.shields.io/badge/updated-every%202%20hours-2E7D32?style=flat-square&logo=githubactions&logoColor=white)](.github/workflows/update-news.yml)
[![Android widget](https://img.shields.io/badge/Android-widget%20APK-3DDC84?style=flat-square&logo=android&logoColor=white)](https://github.com/0x3rq/the-daily-breach/releases/tag/android-widget-latest)

**The Daily Breach** is an automated international cybersecurity newspaper published in Spanish. A scheduled GitHub Action pulls thirteen RSS feeds every two hours, deduplicates the stories, and asks an LLM (Google Gemini or any OpenAI-compatible endpoint) to group coverage of the same incident, write a Spanish headline, a 2–4 sentence summary, a reader-facing severity (`Informativo` / `Normal` / `Importante` / `Crítico`) and a practical "¿Me afecta?" note, and classify each story by country, category and CVEs (internal relevance is kept for the Android widget). The results are committed as a single JSON file, and a static Next.js site is exported and published to GitHub Pages.

- **Ingestion every 2 hours** via GitHub Actions (and runnable locally).
- **One story per incident**: when several feeds cover the same incident, the LLM merges them into a single entry that keeps every source link.
- **Spanish summaries** with a translated headline, 2–4 sentence summary, country, traffic-light severity, "¿Me afecta?" advice, category and detected CVEs.
- **Editorial front page** with a lead story, secondaries, a grid, real-time filters and light/dark modes.
- **100 % static and free**: Next.js exported to HTML/CSS/JS (`out/`), no server or database.
- **World + Spain coverage**: international sources plus dedicated Spanish media.

> **Language:** the newspaper itself is published in Spanish. Repository documentation and metadata are in English.

> **Demo edition:** the repository ships with `data/news.json` containing 26 fictional stories (`demo: true`, `esDemo: true`) from the main sources so the site works without any configuration. The site shows a demo banner, and the first successful real ingestion removes them automatically.

---

## Coverage: World + Spain

- **World:** The Hacker News, BleepingComputer, Krebs on Security, Dark Reading, The Record, SecurityWeek and CISA cover the highest-impact international stories (zero-days, ransomware, massive breaches, cyberespionage, regulation).
- **Spain:** in addition to INCIBE-CERT advisories, the ingestion reads **20minutos Ciberseguridad**, **ComputerHoy Ciberseguridad**, **RedesZone**, **elDiario.es** (general feed, filtered by topic) and **Hackplayers**. This is how waves of attacks on Spanish services (DGT, Chollometro, GLS, Forus, Kutxabank, Redsys, Indra, Aena, Red.es, Brico Depôt, etc.) — and related arrests, court decisions and political reactions — make it into the paper, since they rarely appear in international media.
- Generalist feeds go through a keyword filter before spending LLM quota: RedesZone uses `CYBER_KEYWORDS` on headline plus excerpt; elDiario.es uses its general feed with the stricter `HEADLINE_CYBER_KEYWORDS` filter applied only to headlines, so cybersecurity arrests and policy news published in Politics, Spain, Catalonia or Motor are picked up without pulling in unrelated stories that merely mention "attack" or "security".
- The LLM assigns the country (`ES` for Spain), and the front page includes a **🇪🇸 España** shortcut button plus the country filter (`?pais=ES`) to see only Spanish coverage.

---

## Quick start

Requirements: **Node.js ≥ 20.12** (22 recommended) and npm.

```bash
npm install
npm run dev          # http://localhost:3000
```

The site starts with the demo stories; no keys or network connection are needed to view it.

To run the real ingestion locally:

```bash
cp .env.example .env
# Edit .env and add LLM_API_KEY (for example from Google AI Studio)
npm run ingest:dry   # Simulates ingestion: fetches feeds and deduplicates, no LLM or writes
npm run ingest       # Real ingestion: summarizes with the LLM and updates data/news.json
```

---

## Repository layout

```text
the-daily-breach/
├─ .github/workflows/
│  ├─ update-news.yml        RSS ingestion + commit of data/news.json
│  ├─ deploy.yml             Static build and GitHub Pages deployment
│  └─ build-android.yml      Android widget APK build + release
├─ android/                  Native Android app with the daily Top 5 widget
├─ data/news.json            Persistent news history (rolling 1-year window)
├─ public/favicon.svg
├─ scripts/
│  ├─ ingest.ts              Ingestion CLI
│  └─ lib/
│     ├─ config.ts           Feeds and environment validation
│     ├─ rss.ts              RSS/Atom download and parsing
│     ├─ dedupe.ts           URL and headline-similarity deduplication
│     ├─ prompts.ts          Instructions and JSON schema for the LLM
│     ├─ llm.ts              Gemini/OpenAI client, batching, retries and fault tolerance
│     ├─ schemas.ts          Zod validation of inputs and outputs
│     └─ store.ts            Atomic read/write and history merge
├─ src/
│  ├─ app/
│  │  ├─ globals.css         Color tokens, typography and visual components
│  │  ├─ layout.tsx          Metadata, self-hosted fonts and flash-free theme
│  │  ├─ page.tsx            Loads and validates data/news.json at build time
│  │  └─ icon.svg
│  ├─ components/            Masthead, FilterBar, ArticleCard, NewsDesk, Footer, etc.
│  ├─ lib/                   Filters, URL state, date formatting and flags
│  └─ types/news.ts          Types shared by the site and the ingestion
├─ tests/                    Unit tests (node:test + tsx)
├─ .env.example
├─ next.config.ts            output: "export" and NEXT_PUBLIC_BASE_PATH
└─ package.json
```

---

## Ingestion and AI summaries

### RSS sources

| Source | URL |
| --- | --- |
| The Hacker News | `https://feeds.feedburner.com/TheHackersNews` |
| BleepingComputer | `https://www.bleepingcomputer.com/feed/` |
| Krebs on Security | `https://krebsonsecurity.com/feed/` |
| Dark Reading | `https://www.darkreading.com/rss.xml` |
| The Record | `https://therecord.media/feed` |
| SecurityWeek | `https://www.securityweek.com/feed/` |
| CISA (cybersecurity) | `https://www.cisa.gov/cybersecurity-advisories/all.xml` |
| INCIBE-CERT | `https://www.incibe.es/incibe-cert/alerta-temprana/avisos/feed` |
| 20minutos Ciberseguridad | `https://www.20minutos.es/rss/tecnologia/ciberseguridad/` |
| ComputerHoy Ciberseguridad | `https://computerhoy.20minutos.es/rss/ciberseguridad/` |
| RedesZone | `https://www.redeszone.net/feed/` |
| elDiario.es | `https://www.eldiario.es/rss/` |
| Hackplayers | `https://www.hackplayers.com/feeds/posts/default` |

The last five rows are Spanish media (INCIBE-CERT was already the Spanish authority): 20minutos Ciberseguridad and ComputerHoy Ciberseguridad are dedicated security sections; RedesZone is a broader tech feed filtered by `CYBER_KEYWORDS`; elDiario.es uses its general feed (up to 100 entries) filtered by headline with `HEADLINE_CYBER_KEYWORDS` so arrests, court rulings and political reactions to cyberattacks are captured alongside its technology coverage; Hackplayers is a specialized technical blog.

### What each run does

1. Downloads the thirteen feeds in parallel (a failed feed does not stop the rest). In RedesZone and elDiario.es, non-security entries are discarded first.
2. Keeps the newest entries of each feed within the age window (`MAX_ITEMS_PER_FEED`, `MAX_AGE_DAYS`). Spanish sections have their own limit: 30 in 20minutos Ciberseguridad and 20 in RedesZone and elDiario.es.
3. **Deduplicates** against the history and within the current run:
   - Normalized URL (no protocol, `www.`, tracking parameters or trailing slash).
   - Headline similarity (Jaccard, default `0.75`, configurable via `TITLE_SIMILARITY_THRESHOLD`) with light stemming and verb equivalences.
   - Secondary containment rule (coverage ≥ 0.6 with at least 3 shared informative tokens).
   - Blocked if two headlines mention different CVEs or numeric quantities.
   - Demo stories (`demo`) never count as duplicates.
   - Near-duplicate entries are not lost: their links are attached to the surviving story's `fuentes` (or appended to an existing story's `fuentes` in later runs), so every outlet covering an incident stays available.
4. Processes candidates in batches with the LLM (`LLM_BATCH_SIZE`), up to `MAX_NEW_PER_RUN` per run; the rest stays queued for the next run. Within each batch the LLM groups stories that describe the same incident (same entity, event and timeframe) into one item; thematic similarity alone is not enough to merge.
5. Validates the response with Zod and saves **incrementally** per batch (`data/news.json` is written atomically). **One bad item does not break the batch**: invalid or missing items are retried individually; if `gravedad`, `me_afecta` or `fuentes` are omitted or malformed, safe defaults are filled in (severity derived from relevance when missing, a generic "¿Me afecta?" sentence and the primary source as coverage) instead of discarding the story. Stored `relevancia` is normalized to match `gravedad` (`Crítico` → `Crítica`, `Importante` → `Alta`, `Normal` → `Media`, `Informativo` → `Informativa`) so legacy consumers such as the widget stay coherent. On provider 429/5xx/timeout the request is retried with exponential backoff and jitter; if the quota runs out, saved progress is kept and ingestion resumes on the next run.
6. When the first real stories arrive, demo stories are removed and `esDemo` becomes `false`. Real stories are kept for `RETENTION_DAYS` (365 by default, one year): on every run, stories older than that window are pruned from `data/news.json` even if no new stories arrive. Demo stories never expire by this rule.
7. **Daily widget feed:** the static build also exports `out/widget.json` with the Top 5 stories for the Android widget (highest severity in the last 24 h, filled with the next most important recent stories if needed; never future-dated). Each item links to the front page with `?noticia=<id>`.

### LLM output (strict JSON)

For each incident the following fields are generated and validated:

| Field | Description |
| --- | --- |
| `id` | ID of the primary story of the incident (unchanged from the input) |
| `fuentes` | Array of input IDs covering the same incident, including the primary ID (one entry when the story is not grouped) |
| `titulo_es` | Headline translated and edited into Spanish (synthesizing the group when grouped) |
| `resumen_es` | Objective summary of 2–4 sentences |
| `pais` | `{ codigo, nombre }`: uppercase ISO 3166-1 alpha-2, or `{ "codigo": "GLOBAL", "nombre": "Global" }` when multiple countries are involved |
| `relevancia` | Internal editorial priority kept for the Android widget (`Crítica`, `Alta`, `Media` or `Informativa`); new stories are normalized from `gravedad` |
| `gravedad` | Reader-facing traffic light: `Informativo`, `Normal`, `Importante` or `Crítico` |
| `me_afecta` | Short, practical answer to "¿Me afecta?" (who is affected and what to do) |
| `categoria` | `Vulnerabilidad`, `Ransomware`, `Brecha de datos`, `Ciberespionaje`, `Ciberataque`, `Fraude`, `Regulación` or `Otras` |
| `cve` | List of CVEs in `CVE-AAAA-NNNN` format (may be empty) |

The stored article keeps `titulo_original`, `url_original`, `fuente` and `fecha_publicacion` (ISO 8601 UTC) of the primary story, plus `id`, `fecha_ingesta` and file `version: 1`. It also adds a `fuentes` array of coverage objects resolved from the input feeds:

```json
"fuentes": [
  { "medio": "The Hacker News", "url": "https://...", "titular_original": "...", "fecha_publicacion": "...", "principal": true },
  { "medio": "BleepingComputer", "url": "https://...", "titular_original": "...", "fecha_publicacion": "...", "principal": false }
]
```

`gravedad`, `me_afecta` and `fuentes` are optional in stored history for backward compatibility: older articles without them render with a severity derived from `relevancia` (`Crítica` → `Importante`, `Alta`/`Media` → `Normal`, `Informativa` → `Informativo`) and a generic "¿Me afecta?" sentence; stories with an explicit `gravedad` keep it. The front page shows a single reader-facing scale, the traffic light (`Informativo` green, `Normal` blue, `Importante` amber, `Crítico` red), with no second relevance badge; `relevancia` remains internal. Existing fields (`id`, `titulo_es`, `resumen_es`, `titulo_original`, `url_original`, `fuente`, `fecha_publicacion`, `pais`, `relevancia`, `categoria`, `cve`, `fecha_ingesta`, `demo`) and the `widget.json` payload are unchanged.

**Token limits:** with `LLM_BATCH_SIZE=8` and `maxOutputTokens: 8192`, a batch of 8 stories (including `me_afecta` and `fuentes`) uses roughly 2–3k output tokens, so no change is required. If you raise `LLM_BATCH_SIZE`, keep it at 8 or lower it to 6 when responses are truncated (`finishReason: MAX_TOKENS`); truncated batches are automatically retried story by story.

### LLM providers

`LLM_PROVIDER` accepts `gemini` or `openai`. With `openai` you can target any compatible endpoint by changing `LLM_BASE_URL` and `LLM_MODEL`:

| Provider | Configuration |
| --- | --- |
| Google AI Studio (Gemini) | `LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-3.5-flash-lite` (default), free key at <https://aistudio.google.com/apikey> |
| OpenAI | `LLM_PROVIDER=openai`, `LLM_MODEL=gpt-4o-mini` (default), `LLM_API_KEY=sk-...` |
| OpenRouter | `LLM_PROVIDER=openai`, `LLM_BASE_URL=https://openrouter.ai/api/v1`, `LLM_MODEL=<model>` |
| Groq | `LLM_PROVIDER=openai`, `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=<model>` |
| Ollama (local) | `LLM_PROVIDER=openai`, `LLM_BASE_URL=http://localhost:11434/v1`, `LLM_API_KEY=ollama`, `LLM_MODEL=<model>` |

### Environment variables

All of them are documented in `.env.example`. The CLI loads `.env` if present without overwriting variables already defined in the environment (handy in CI).

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | `gemini` | `gemini` or `openai` |
| `LLM_API_KEY` | — | Required for real ingestion; `ingest:dry` does not need it |
| `LLM_MODEL` | `gemini-3.5-flash-lite` / `gpt-4o-mini` | Model to use |
| `LLM_BASE_URL` | per provider | Alternative base endpoint |
| `LLM_BATCH_SIZE` | `8` | Stories per LLM call (1–25) |
| `MAX_NEW_PER_RUN` | `40` | Maximum new stories processed per run (1–500) |
| `MAX_ITEMS_PER_FEED` | `12` | Most recent entries considered per feed (1–100). Spanish sections have their own limit: 30 in 20minutos Ciberseguridad, 20 in ComputerHoy Ciberseguridad and RedesZone, and 100 in elDiario.es |
| `MAX_AGE_DAYS` | `21` | Maximum accepted age of a feed entry (1–365) |
| `RETENTION_DAYS` | `365` | Rolling history window in `data/news.json`; older real stories are pruned (1–3650) |
| `LLM_TIMEOUT_MS` | `90000` | Timeout per LLM request |
| `LLM_MAX_RETRIES` | `4` | Retries on 429/5xx/timeout (0–10) |
| `LLM_RETRY_BASE_DELAY_MS` | `1000` | Base backoff delay |
| `LLM_MAX_RETRY_DELAY_MS` | `30000` | Maximum delay between retries |
| `FEED_TIMEOUT_MS` | `15000` | Timeout per feed |
| `FEED_RETRIES` | `1` | Retries per feed (0–5) |
| `TITLE_SIMILARITY_THRESHOLD` | `0.75` | Jaccard threshold for headlines (0.3–1) |
| `NEWS_DATA_FILE` | `data/news.json` | Path to the history file |
| `DEPLOY_HOOK_URL` | — | Optional build/deploy hook for Netlify, Cloudflare Pages or Vercel |
| `NEXT_PUBLIC_BASE_PATH` | — | Public subdirectory (only for builds served under a subpath, e.g. GitHub Pages) |

### CLI usage

```bash
npm run ingest                 # Real ingestion
npm run ingest:dry             # Fetch and deduplicate without LLM or writes
npm run ingest -- --dry-run    # Same as ingest:dry
npx tsx scripts/ingest.ts --help
```

---

## Front page

- **Classic masthead** with the paper's name, edition date in Spanish and "Actualizado hace X min" (refreshes every 30 s).
- **Editorial hierarchy**: lead story (most recent `Importante` or `Crítico`; with severity sorting, the highest-ranked one), up to two secondaries and a grid of 12 stories with "Cargar más" (+12).
- **Cards** with the Spanish headline, summary, local date/time, country with flag, source, category, a single traffic-light severity badge (`Informativo` green / `Normal` blue / `Importante` amber / `Crítico` red) and CVE chips. Below the summary every card shows **"¿Me afecta?"** with a short practical note. When other outlets cover the same incident, a **"Cobertura en X medios"** disclosure lists their links while the headline and main button still point to the primary source. The original English headline unfolds under "Titular original", and external links open in a new tab (`rel="noopener noreferrer"`).
- **Spanish coverage in one click**: the **🇪🇸 España** button in the filter bar toggles `?pais=ES` (and off again when clicked); it is also available in the country dropdown.
- **World map by country** (`/mapa/`): the **Mapa mundial** button in the masthead opens an interactive world map shaded in red by volume of non-informative news (`Informativo` stories are excluded; countries with no news stay neutral). Clicking a country — or a row in the ranking — shows its severity/category breakdown, a link to `/?pais=<code>` and the full historical list of that country's news. The selection is reflected in `?pais=<code>` and tiny territories (e.g. Singapore) are shown as clickable markers. The SVG geometry (`src/lib/world-map.json`) is generated from Natural Earth 110m data (public domain) with country names from `world-countries` (ODbL).
- **Light and dark mode** (paper `#FAF9F6` by default, dark follows the system), with a theme button and persistence in `localStorage` (`daily-breach-theme`). The theme is applied before first paint to avoid flicker.
- **Text-first design, no images**: feeds do not provide images reliably; visual hierarchy comes from serif/sans typography, rules, whitespace and a semantic color bar per severity level.
- **No blocking JavaScript**: the exported HTML already contains the full front page; hydration only adds filters, theme and the clock.

### Persistent URL filters

All filters are stored in the query string (share a link and the same view is reproduced). Invalid values are ignored without breaking the page.

| Parameter | Values | Example |
| --- | --- | --- |
| `periodo` | `hoy`, `ayer`, `7d`, `30d`, `fecha` (default `todo`) | `?periodo=30d` |
| `fecha` | `YYYY-MM-DD` (only with `periodo=fecha`; visitor's local timezone) | `?periodo=fecha&fecha=2026-12-22` |
| `gravedad` | Comma-separated list: `critico`, `importante`, `normal`, `informativo` (legacy `relevancia=critica,alta,media,informativa` is still accepted and mapped to `importante`, `normal`, `normal`, `informativo`) | `?gravedad=critico,importante` |
| `pais` | ISO alpha-2 code or `GLOBAL` | `?pais=ES` |
| `categoria` | Exact category name (accents and case accepted) | `?categoria=Brecha%20de%20datos` |
| `fuente` | Exact source name | `?fuente=The%20Record` |
| `q` | Free text (up to 120 characters), accent-insensitive search across headlines, summary, source, country, category and CVE | `?q=ransomware` |
| `orden` | `gravedad` (default `recentes`; legacy `relevancia` is accepted as `gravedad`) | `?orden=gravedad` |
| `noticia` | Story id to highlight and scroll into view (used by the Android widget) | `?noticia=n_51c0201efa1f95e1` |

### Web interface (Liquid Glass)

This is a static Next.js export with a liquid-glass UI inspired by UmbrelOS: an animated aurora wallpaper (switchable between Aurora / Sunset / Ocean, persisted in `localStorage`), frosted glass panels, squircle category icons, light/dark theme toggle (dark by default, no flash on load), `⌘K`/`Ctrl+K` search focus, a floating back-to-top button in the bottom-right corner that only appears after scrolling, and a blue→violet→pink dot-matrix world map on `/mapa/`. No bottom dock: navigation lives in the floating top bar.

Key front-end components live in `src/components/` (`Masthead`, `FilterBar`, `ArticleCard`, `CategoryIcon`, `WallpaperPicker`, `ThemeToggle`, `ScrollToTop`, `NewsDesk`, `CountryMap`, `Footer`); design tokens and glass styles are in `src/app/globals.css`.

### Android widget

The `android/` folder contains a small native Android app (minSdk 26 / Android 8, no third-party dependencies) whose home-screen widget rotates through the day's **5 most important stories**, styled with the same liquid-glass dark theme (aurora screen, frosted glass cards, blue squircle icon, severity-coloured kickers, glowing active dot):

- **One story per page, swipe up** (vertically) to move to the next one and **swipe down** to go back; the stack loops from the last story to the first. The widget is **resizable** in both directions (from a compact 2x1 tile up to a full-screen panel): compact sizes drop the header, source and dots to give the headline almost all the space, while large sizes show the full edition header and an **Actualizar** pill when an update is available. Each story has **5 dots on the right** in standard and large sizes; the brightest dot shows the current position.
- **Tap the headline** to open `https://0x3rq.github.io/the-daily-breach/?noticia=<id>` in the browser: the front page scrolls to that card, highlights it, and the card's Spanish summary and "Titular original" link take you to the source article.
- **Daily refresh at 07:00** local time via `AlarmManager` (also rescheduled after reboot, app update or opening the app), plus an immediate refresh when the widget is added or the user taps "Actualizar noticias ahora".
- Data comes from `out/widget.json` (downloaded each morning); if the network fails, the last cached edition is kept. Each morning refresh also checks GitHub Releases for a newer app version.
- **Built-in updates from GitHub:** the app screen has an **Actualizaciones** card that queries `https://api.github.com/repos/0x3rq/the-daily-breach/releases/tags/android-widget-latest`, compares the published `versionCode` with the installed one, downloads `the-daily-breach-widget.apk` through `DownloadManager` and launches the system installer (`REQUEST_INSTALL_PACKAGES`). Tapping the **Actualizar** pill in the widget header opens the app and starts the update automatically. The release body carries a hidden `<!-- dailybreach:version=X;code=N -->` marker written by the workflow from `android/app/build.gradle.kts`; bump both `versionCode` and `versionName` there to publish an update.

**Install (no Android Studio needed):** the **Compilar app y widget Android** workflow builds the APK on every change under `android/` and attaches it to the release [**android-widget-latest**](https://github.com/0x3rq/the-daily-breach/releases/tag/android-widget-latest). Download `the-daily-breach-widget.apk` on the phone, allow installing unknown apps for the browser/file manager, install it, open **The Daily Breach** and tap **"Añadir widget a la pantalla de inicio"** (or long-press the home screen → **Widgets** → **The Daily Breach**). The workflow can also be run manually from **Actions → Compilar app y widget Android → Run workflow**; the APK is available as the `the-daily-breach-widget` artifact.

**Stable signing for in-place updates (required for auto-update):** Android only installs an update over an existing app when both APKs share the same signing key. By default the workflow falls back to a debug APK, whose key changes on every CI run, so in-place updates are not possible in that mode (each install would require uninstalling the previous version). To enable in-place updates, create a release keystore once and add four repository secrets under **Settings → Secrets and variables → Actions**:

```bash
keytool -genkeypair -v -keystore daily-breach-release.jks -alias dailybreach \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 daily-breach-release.jks   # paste as ANDROID_KEYSTORE_BASE64
```

- `ANDROID_KEYSTORE_BASE64` — the base64-encoded keystore file.
- `ANDROID_KEYSTORE_PASSWORD` — keystore password.
- `ANDROID_KEY_ALIAS` — key alias (`dailybreach` in the example).
- `ANDROID_KEY_PASSWORD` — key password.

When these secrets exist, `build-android.yml` decodes the keystore and builds a signed release APK (`assembleRelease`) instead of the debug fallback. Because the first builds were debug-signed with an ephemeral key, uninstall the old app once before installing the first release-signed APK; every update after that installs in place. Never commit the keystore to the repository.

---

## Local testing

```bash
npm test             # 93 unit tests (node:test + tsx)
npm run typecheck    # TypeScript in strict mode
npm run build        # Static export into out/
npm run check        # typecheck + test + build
```

Tests cover source configuration and the topic filter (`tests/config.test.ts`), deduplication (`tests/dedupe.test.ts`), RSS/Atom parsing (`tests/rss.test.ts`), history merge, coverage additions, demo removal and retention pruning (`tests/store.test.ts`), the LLM client with batching, incident grouping, severity defaults and isolated failures (`tests/llm.test.ts`), severity filters and legacy URL compatibility (`tests/filters.test.ts`), the country map aggregation, heat scale and map assets (`tests/map.test.ts`) and the daily widget Top 5 selection without duplicate incidents (`tests/widget.test.ts`).

To inspect the exported site as it will be published:

```bash
npm run build
python -m http.server 4173 --directory out
# Open http://127.0.0.1:4173/
```

Suggested manual checks: combined filters and URL reload, search, "Cargar más", empty state, theme switch (no flicker on reload), "¿Me afecta?" and "Cobertura en X medios" disclosures, and mobile view. Real ingestion can be tested without touching history by backing up `data/news.json` and running `npm run ingest`; `npm run ingest:dry` checks feeds and deduplication without calling the LLM.

To simulate a deployment under a subdirectory (like a GitHub Pages project site):

```bash
NEXT_PUBLIC_BASE_PATH=/the-daily-breach npm run build
```

---

## Free deployment

### GitHub Pages (recommended, included in the repo)

The repository ships with three workflows:

- **`.github/workflows/update-news.yml`** ("Actualizar noticias") — scheduled every 2 hours (`cron: '0 */2 * * *'`, UTC) and on demand via `workflow_dispatch`. GitHub Actions cron is best-effort and can delay or skip runs (especially from the top of the hour); if there are no new or expired stories, the ingestion neither calls the LLM nor commits. It installs dependencies, runs the ingestion and commits `data/news.json` when there are new stories or expired ones to prune. If ingestion fails after saving a batch, the commit step still runs (`if: always()`) so progress is not lost; the push retries with rebase if the remote moved. After publishing, it calls `DEPLOY_HOOK_URL` if defined.
- **`.github/workflows/deploy.yml`** ("Desplegar en GitHub Pages") — builds `out/` (including `widget.json`) and publishes it to GitHub Pages when:
  - there is a `push` to `main` (code or data changes);
  - "Actualizar noticias" finishes with changes (`workflow_run`, because pushes made with `GITHUB_TOKEN` do not trigger other `on: push` workflows);
  - it is started manually (`workflow_dispatch`).
- **`.github/workflows/build-android.yml`** ("Compilar app y widget Android") — runs on changes under `android/` or manually; builds the APK with Gradle 8.9 + JDK 17 (signed release APK when the Android signing secrets are set, debug fallback otherwise), uploads it as an artifact and publishes it in the `android-widget-latest` release with the version marker the in-app updater reads.

> **Want a strict 2-hour trigger?** GitHub's scheduler cannot guarantee exact minutes on free public repositories. For reliable updates every 2 hours, point a free external cron service (e.g. cron-job.org) at the GitHub `workflow_dispatch` API for **Actualizar noticias**, or rely on the 2-hour schedule and accept some jitter. The ingestion is idempotent, so extra runs are harmless.

Steps for this repository (`0x3rq/the-daily-breach`):

1. Create a **public** repository named `the-daily-breach` on GitHub and push the project to `main`.
2. Go to **Settings → Pages → Build and deployment** and select **Source: GitHub Actions**.
3. Go to **Settings → Secrets and variables → Actions** and add:
   - **Secret** `LLM_API_KEY` (required for real ingestion).
   - Optional **variables**: `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`, `LLM_BATCH_SIZE`, `MAX_NEW_PER_RUN`, `RETENTION_DAYS`.
   - Optional **secret** `DEPLOY_HOOK_URL` (only if you also deploy to another platform).
4. Go to **Settings → Actions → General → Workflow permissions** and make sure the token can write (the workflow already declares `permissions: contents: write`; if your organization restricts it, enable "Read and write permissions").
5. Run **Actions → Actualizar noticias → Run workflow** once so you do not have to wait for the next scheduled run. When the first real story is published, the demo edition is removed and, when the workflow finishes, **Desplegar en GitHub Pages** rebuilds and publishes the site.
6. The newspaper will be live at **<https://0x3rq.github.io/the-daily-breach/>**. `deploy.yml` gets the `base_path` from `actions/configure-pages` and passes it as `NEXT_PUBLIC_BASE_PATH`, so links, favicon and assets work under the subdirectory.

> The first deployment on an account that has never used Pages may require approving/confirming publication in the repository settings.

### Other free platforms

The output is a static folder (`out/`), so it works on any static host. Common settings: build command `npm run build`, output directory `out`, Node 22.

| Platform | Configuration |
| --- | --- |
| **Cloudflare Pages** | Connect the repo; build `npm run build`; output `out`; variable `NODE_VERSION=22`. Optional: set its deploy hook as `DEPLOY_HOOK_URL`. |
| **Netlify** | Build `npm run build`; publish `out`; variable `NODE_VERSION=22`. Create a build hook and store it as `DEPLOY_HOOK_URL` if you want ingestion to trigger a deploy. |
| **Vercel** | Import the repo; it detects Next.js and the static export; build `npm run build`. Optional: deploy hook in `DEPLOY_HOOK_URL`. |
| **Any static host** | Run `npm run build` and upload the contents of `out/`. If served from a subdirectory, build with `NEXT_PUBLIC_BASE_PATH=/subpath`. |

Pushes from the GitHub Actions bot do reach Git integrations on these platforms (they usually rebuild on their own); `DEPLOY_HOOK_URL` is the fallback if your setup does not rebuild on those commits or if you deploy separately.

---

## Maintenance and troubleshooting

- **No `LLM_API_KEY`:** `npm run ingest` exits with an explanatory configuration error. Use `npm run ingest:dry` to test the feeds without AI.
- **LLM quota or rate limit (429):** ingestion retries with backoff; if exhausted, it keeps what was already saved and exits with code 1 so you see it in Actions. Lower `MAX_NEW_PER_RUN` or `LLM_BATCH_SIZE`, or use a lighter model such as `gemini-3.5-flash-lite`.
- **Truncated LLM responses (`MAX_TOKENS`):** the batch is retried story by story. Keep `LLM_BATCH_SIZE` at 8 (or lower it to 6) instead of raising it; the 8192-token output cap is enough for the grouped schema at those batch sizes.
- **One feed fails:** the others are processed normally; the per-source summary marks it with `✗` in the log. If all feeds fail, the history is not modified.
- **The cron is delayed:** GitHub Actions may delay or skip scheduled runs at peak times (often around the top of the hour), so the 2-hour schedule can drift. `concurrency` prevents two ingestions from overlapping and overwriting `data/news.json`. For guaranteed 2-hour timing, trigger `workflow_dispatch` from an external cron service.
- **History retention:** `data/news.json` keeps a rolling window of `RETENTION_DAYS` (365 by default, one year); older real stories are pruned automatically on the next run, even when no new stories arrive. Demo stories are only removed by the first real ingestion.
- **Cron disabled for inactivity:** GitHub disables `schedule` workflows in repositories without activity for 60 days; re-enable it with a manual run (`workflow_dispatch`).
- **Deployment does not appear after ingestion:** check that `deploy.yml` exists on `main`, that Pages uses "GitHub Actions" as its source and that the latest commit on `main` is the ingestion commit. You can also run `deploy.yml` manually.
- **Initial backlog:** if the history was empty or has not run for days, ingestion processes at most `MAX_NEW_PER_RUN` stories per run (40 by default) and leaves the rest queued. Spanish sections review up to 30 entries per run, so their attack wave is not lost while the queue drains; you can raise `MAX_NEW_PER_RUN` (e.g. to 120) for the first manual run to catch up faster.
- **Keep the demo edition:** back up `data/news.json` before the first real ingestion; when the first real story arrives, the 26 fictional stories are removed from the file.
- **Cost and secrets:** `.env` is in `.gitignore`. On GitHub, `LLM_API_KEY` and `DEPLOY_HOOK_URL` are stored as Secrets, never in code. Ingestion only consumes the quota of the chosen provider; static hosting and GitHub Actions (on public repos, within the free minutes) have no cost.

---

## Notes

- Headlines, summaries and links belong to their respective sources; this site always links back to the original article.
- Demo stories are fictional and only exist so the front page is browsable before configuring ingestion.
- The project uses Next.js 16 (App Router, `output: "export"`), React 19, TypeScript, Tailwind CSS 4 and self-hosted variable fonts (Newsreader, Inter and JetBrains Mono).

---

Built by [0x3rq](https://github.com/0x3rq).
