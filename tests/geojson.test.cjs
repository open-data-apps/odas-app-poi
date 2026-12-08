const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

// Funktionen aus app.js extrahieren (Klammerbilanz) und im vm ausführen.
const src = fs.readFileSync(path.join(__dirname, "../app/app.js"), "utf8");
function funktion(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} nicht in app.js gefunden`);
  let depth = 0, end = src.indexOf(") {", start) + 2;
  for (let i = end; i < src.length; i++) {
    if (src[i] === "{") depth++;
    if (src[i] === "}" && --depth === 0) { end = i + 1; break; }
  }
  return src.slice(start, end);
}
const ctx = vm.createContext({});
vm.runInContext(["istPoiRessource", "parseGeoJsonPois", "istGeoJsonRessource", "ordnePoiRessourcen", "poiRessourceLaden", "verworfeneZeilen"].map(funktion).join("\n"), ctx);
// Objekte aus dem vm haben fremde Prototypen; für deepEqual in normale Objekte umwandeln.
const plain = (x) => JSON.parse(JSON.stringify(x));

const fc = { type: "FeatureCollection", features: [
  { type: "Feature", properties: { name: "Stabsbrunnen", plz: "76275" }, geometry: { type: "Point", coordinates: [8.4077, 48.9407] } },
  { type: "Feature", properties: { name: "Fläche" }, geometry: { type: "Polygon", coordinates: [[[8, 48], [8.1, 48], [8, 48.1], [8, 48]]] } },
  { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [8.4, 48.9] } }] };

test("GeoJSON-Punkte werden POIs (Länge/Breite richtig herum)", () => {
  const r = ctx.parseGeoJsonPois(fc);
  assert.equal(r.pois.length, 1);
  assert.deepEqual(plain(r.pois[0]), { id: "", name: "Stabsbrunnen", latitude: 48.9407, longitude: 8.4077, description: "" });
});

test("Polygon und namenlos verworfen", () => {
  assert.equal(ctx.parseGeoJsonPois(fc).verworfen, 2);
});

test("Leere oder kaputte Eingabe", () => {
  assert.deepEqual(plain(ctx.parseGeoJsonPois(null)), { pois: [], verworfen: 0 });
});

test("Ressourcenfilter: CSV wie bisher, GeoJSON neu, PDF nicht", () => {
  assert.equal(ctx.istPoiRessource({ format: "CSV" }), true);
  assert.equal(ctx.istPoiRessource({ format: "GeoJSON" }), true);
  assert.equal(ctx.istPoiRessource({ format: "PDF" }), false);
});

test("CSV zuerst, GeoJSON danach (Reihenfolge der CSV bleibt)", () => {
  const r = ctx.ordnePoiRessourcen([{ id: "g", format: "GeoJSON" }, { id: "c1", format: "CSV" }, { id: "c2", format: "csv" }]);
  assert.deepEqual(plain(r).map((x) => x.id), ["c1", "c2", "g"]);
});

test("GeoJSON nur als Rückfall, wenn CSV keine POIs geliefert hat (keine Dubletten)", () => {
  assert.equal(ctx.poiRessourceLaden({ format: "CSV" }, 5), true);
  assert.equal(ctx.poiRessourceLaden({ format: "GeoJSON" }, 5), false);
  assert.equal(ctx.poiRessourceLaden({ format: "GeoJSON" }, 0), true);
});

test("Projizierte Koordinaten (außerhalb Länge/Breite) werden verworfen", () => {
  const r = ctx.parseGeoJsonPois({ type: "FeatureCollection", features: [
    { type: "Feature", properties: { name: "UTM-Punkt" }, geometry: { type: "Point", coordinates: [456000, 5420000] } }] });
  assert.deepEqual(plain(r), { pois: [], verworfen: 1 });
});

test("Rückfall auf GeoJSON: verworfene Zeilen der zuvor gelesenen CSV zählen nicht (falsch benannte CSV im Datensatz)", () => {
  let n = ctx.verworfeneZeilen(0, { format: "CSV" }, 55);
  n = ctx.verworfeneZeilen(n, { format: "GeoJSON" }, 0);
  assert.equal(n, 0);
});

test("GeoJSON-Rückfall meldet nur seine eigenen verworfenen Punkte", () => {
  assert.equal(ctx.verworfeneZeilen(55, { format: "GeoJSON" }, 2), 2);
});

test("Nur CSV: verworfene Zeilen aller CSV-Dateien zählen wie bisher zusammen", () => {
  let n = ctx.verworfeneZeilen(0, { format: "CSV" }, 2);
  n = ctx.verworfeneZeilen(n, { format: "csv" }, 3);
  assert.equal(n, 5);
});
