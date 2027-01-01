import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCountryMapData, heatLevel, HEAT_LEVELS } from "../src/lib/country-map";
import worldMap from "../src/lib/world-map.json";
import type { NewsArticle } from "../src/types/news";

function makeArticle(index: number, overrides: Partial<NewsArticle> = {}): NewsArticle {
  return {
    id: `n_${String(index).padStart(4, "0")}`,
    titulo_es: `Titular de prueba ${index}`,
    resumen_es: `Resumen de prueba ${index}.`,
    titulo_original: `Original headline ${index}`,
    url_original: `https://example.com/news/${index}`,
    fuente: "The Hacker News",
    fecha_publicacion: new Date(Date.UTC(2026, 11, 20, 10, 0, index)).toISOString(),
    pais: { codigo: "ES", nombre: "España" },
    relevancia: "Alta",
    gravedad: "Importante",
    categoria: "Ciberataque",
    cve: [],
    fecha_ingesta: new Date(Date.UTC(2026, 11, 21, 1, 0, 0)).toISOString(),
    ...overrides,
  };
}

describe("mapa por país", () => {
  it("agrupa por país sin informativas ni globales y ordena por total", () => {
    const data = buildCountryMapData([
      makeArticle(1, { pais: { codigo: "US", nombre: "Estados Unidos" }, gravedad: "Crítico" }),
      makeArticle(2, { pais: { codigo: "ES", nombre: "España" }, gravedad: "Normal" }),
      makeArticle(3, { pais: { codigo: "ES", nombre: "España" }, gravedad: "Importante" }),
      makeArticle(4, { pais: { codigo: "ES", nombre: "España" }, gravedad: "Informativo" }),
      makeArticle(5, { pais: { codigo: "GLOBAL", nombre: "Global" }, gravedad: "Crítico" }),
      makeArticle(6, { pais: { codigo: "FR", nombre: "Francia" }, gravedad: "Normal", categoria: "Regulación" }),
    ]);

    assert.deepEqual(
      data.countries.map((country) => [country.codigo, country.total]),
      [
        ["ES", 2],
        ["US", 1],
        ["FR", 1],
      ],
    );
    assert.equal(data.maxCount, 2);
    assert.equal(data.excludedInformativo, 1);
    assert.equal(data.excludedGlobal, 1);
    assert.equal(data.byCode.get("ES")?.bySeverity.Importante, 1);
    assert.equal(data.byCode.get("ES")?.bySeverity.Normal, 1);
    assert.equal(data.byCode.get("ES")?.byCategory[0].categoria, "Ciberataque");
    // Dentro del país, las noticias van de más reciente a más antigua.
    assert.equal(data.byCode.get("ES")?.articles[0].id, "n_0003");
  });

  it("la intensidad del rojo crece con el número de noticias y se limita a 5 niveles", () => {
    assert.equal(heatLevel(0, 100), 0);
    assert.equal(heatLevel(1, 1), 1);
    assert.equal(heatLevel(100, 100), HEAT_LEVELS);

    let previous = 0;
    for (let count = 1; count <= 100; count += 1) {
      const level = heatLevel(count, 100);
      assert.ok(level >= 1 && level <= HEAT_LEVELS);
      assert.ok(level >= previous);
      previous = level;
    }
    assert.ok(heatLevel(1, 100) < heatLevel(100, 100));
  });

  it("el mapa contiene los países y marcadores para territorios pequeños", () => {
    const ids = new Set(worldMap.countries.map((country) => country.id).filter(Boolean));
    assert.ok(ids.has("US"));
    assert.ok(ids.has("ES"));
    assert.ok(ids.has("AR"));
    const markerIds = new Set(worldMap.markers.map((marker) => marker.id));
    assert.ok(markerIds.has("SG"));
    assert.equal(new Set(worldMap.countries.filter((country) => country.id).map((country) => country.id)).size, worldMap.countries.filter((country) => country.id).length);
  });
});
