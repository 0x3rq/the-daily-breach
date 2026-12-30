import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CYBER_KEYWORDS, FEEDS, HEADLINE_CYBER_KEYWORDS } from "../scripts/lib/config";

const MANDATORY_URLS = [
  "https://feeds.feedburner.com/TheHackersNews",
  "https://www.bleepingcomputer.com/feed/",
  "https://krebsonsecurity.com/feed/",
  "https://www.darkreading.com/rss.xml",
  "https://therecord.media/feed",
  "https://www.securityweek.com/feed/",
  "https://www.cisa.gov/cybersecurity-advisories/all.xml",
  "https://www.incibe.es/incibe-cert/alerta-temprana/avisos/feed",
];

describe("configuración de fuentes RSS", () => {
  it("mantiene las ocho fuentes obligatorias y añade cobertura española", () => {
    const urls = new Set(FEEDS.map((feed) => feed.url));
    for (const url of MANDATORY_URLS) assert.ok(urls.has(url), `Falta la fuente obligatoria ${url}`);

    const spanishMedia = FEEDS.filter((feed) => feed.language === "es" && feed.kind === "medio").map(
      (feed) => feed.name,
    );
    for (const name of [
      "20minutos Ciberseguridad",
      "ComputerHoy Ciberseguridad",
      "RedesZone",
      "elDiario.es",
      "Hackplayers",
    ]) {
      assert.ok(spanishMedia.includes(name), `Falta la fuente española ${name}`);
    }

    // Las secciones españolas revisan más entradas para no perder la oleada de ataques.
    const venti = FEEDS.find((feed) => feed.id === "20minutos");
    assert.ok((venti?.maxItems ?? 0) >= 26, "20minutos debe revisar al menos 26 entradas");
    const computerhoy = FEEDS.find((feed) => feed.id === "computerhoy");
    assert.equal(computerhoy?.url, "https://computerhoy.20minutos.es/rss/ciberseguridad/");
    assert.ok((computerhoy?.maxItems ?? 0) >= 20, "ComputerHoy debe revisar al menos 20 entradas");
    for (const id of ["redeszone", "eldiario"]) {
      assert.ok((FEEDS.find((feed) => feed.id === id)?.maxItems ?? 0) >= 20, `${id} debe revisar al menos 20 entradas`);
    }
    // elDiario.es usa el feed general filtrado por titular para captar detenciones y política.
    const eldiario = FEEDS.find((feed) => feed.id === "eldiario");
    assert.equal(eldiario?.url, "https://www.eldiario.es/rss/");
    assert.equal(eldiario?.relevant, HEADLINE_CYBER_KEYWORDS);
    assert.equal(eldiario?.titleOnly, true);
    assert.ok((eldiario?.maxItems ?? 0) >= 100, "elDiario.es debe revisar al menos 100 entradas");
  });

  it("no repite identificadores, nombres ni URLs y todas usan https", () => {
    const ids = FEEDS.map((feed) => feed.id);
    const names = FEEDS.map((feed) => feed.name);
    const urls = FEEDS.map((feed) => feed.url);
    assert.equal(new Set(ids).size, FEEDS.length, "Hay ids duplicados");
    assert.equal(new Set(names).size, FEEDS.length, "Hay nombres duplicados");
    assert.equal(new Set(urls).size, FEEDS.length, "Hay URLs duplicadas");
    for (const feed of FEEDS) {
      assert.ok(feed.url.startsWith("https://"), `${feed.name} debe usar https`);
      assert.match(feed.id, /^[a-z0-9]+$/);
      if (feed.maxItems !== undefined) {
        assert.ok(Number.isInteger(feed.maxItems) && feed.maxItems >= 1 && feed.maxItems <= 100);
      }
    }
  });

  it("el filtro temático acepta ciberseguridad y descarta notas generalistas", () => {
    assert.equal(CYBER_KEYWORDS.global, false);
    assert.equal(CYBER_KEYWORDS.sticky, false);
    assert.equal(CYBER_KEYWORDS.test("El ciberataque a la DGT podría haber comprometido datos"), true);
    assert.equal(
      CYBER_KEYWORDS.test("GLS, Chollometro y los gimnasios Forus, nuevas víctimas de la oleada de ciberataques en España"),
      true,
    );
    assert.equal(CYBER_KEYWORDS.test("Apple patches iOS zero-day exploited in targeted attacks"), true);
    assert.equal(CYBER_KEYWORDS.test("SpaceX recupera las dos etapas de Starship en un mismo vuelo"), false);
    assert.equal(CYBER_KEYWORDS.test("Comprobar Lotería de Navidad: descubre si tu número ha sido premiado"), false);

    for (const feed of FEEDS) {
      if (!feed.relevant) continue;
      // Un filtro con bandera global alternaría resultados entre llamadas.
      assert.equal(feed.relevant.global || feed.relevant.sticky, false, `${feed.name} usa un filtro con estado`);
    }
    assert.ok(FEEDS.some((feed) => feed.relevant === CYBER_KEYWORDS));
  });

  it("el filtro de titulares generales acepta detenciones de ciberataques y descarta política o sucesos", () => {
    assert.equal(HEADLINE_CYBER_KEYWORDS.global, false);
    assert.equal(HEADLINE_CYBER_KEYWORDS.sticky, false);
    assert.equal(
      HEADLINE_CYBER_KEYWORDS.test("Prisión provisional para el joven detenido como presunto autor del ciberataque a la DGT"),
      true,
    );
    assert.equal(
      HEADLINE_CYBER_KEYWORDS.test("La Guardia Civil detiene en Barcelona a un 'hacker' chino por el ciberataque contra la DGT"),
      true,
    );
    assert.equal(
      HEADLINE_CYBER_KEYWORDS.test("La Agencia Tributaria alerta de un segundo acceso no autorizado a datos de los contribuyentes"),
      true,
    );
    assert.equal(HEADLINE_CYBER_KEYWORDS.test("Al menos 15 muertos tras un ataque ucraniano en la región rusa de Kursk"), false);
    assert.equal(HEADLINE_CYBER_KEYWORDS.test("El Gobierno aprueba una nueva ley de seguridad ciudadana"), false);
    assert.equal(HEADLINE_CYBER_KEYWORDS.test("Una estafa en una feria de autocaravanas deja a decenas de afectados"), false);
  });
});
