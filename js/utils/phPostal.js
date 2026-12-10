// ============================================================
// Philippine postal codes (ZIP) from PHLPost's list.
// Given a province and a city/municipality this finds the postal code(s) that cover it.
// The list is in js/data/ph-postal-codes.json (see scripts/build-postal-data.mjs for where it comes from),
// and is only downloaded on the pages that have an address form.
// ============================================================
import { ALL_PROVINCES, METRO_MANILA } from "../config/philippines.js";

let dataPromise = null;

// Loads the list once. Returns null (and the form simply works without suggestions) if it cannot be loaded.
export function loadPostalData() {
  if (!dataPromise) {
    dataPromise = fetch(new URL("../data/ph-postal-codes.json", import.meta.url))
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
  }
  return dataPromise;
}

// "Sta. Rosa City" -> "santa rosa", "Dasmariñas" -> "dasmarinas", "City of Manila" -> "manila"
export function normalizePlace(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(city of|municipality of)\b/g, " ")
    .replace(/\bcity\b/g, " ")
    .replace(/\bsto\b\.?/g, "santo")
    .replace(/\bsta\b\.?/g, "santa")
    .replace(/\bgen\b\.?/g, "general")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Several entries for one ZIP are merged: [{ zip: "1100", label: "Quezon City CPO, Project 6" }]
function entriesFor(list) {
  const byZip = new Map();
  list.forEach(([zip, label]) => {
    const labels = byZip.get(zip) || [];
    if (label && !labels.includes(label)) labels.push(label);
    byZip.set(zip, labels);
  });
  return [...byZip].map(([zip, labels]) => ({ zip, label: labels.join(", ") }));
}

// Finds the postal code(s) for a city in a province.
// Returns null when the city is not in the list, otherwise { cityName, options: [{ zip, label }], narrowed }.
// When there are several codes, the street text is used to pick the right one if it names the barangay/area.
export function findPostalOptions(data, province, city, street = "") {
  const cities = data && data.provinces && data.provinces[province];
  const query = normalizePlace(city);
  if (!cities || !query) return null;

  const names = Object.keys(cities);
  let matches = names.filter((name) => normalizePlace(name) === query);
  if (!matches.length && query.length >= 4) {
    // "Quezon" for "Quezon City", or a name with a short suffix
    matches = names.filter((name) => {
      const key = normalizePlace(name);
      return key.startsWith(query + " ") || query.startsWith(key + " ");
    });
  }
  if (!matches.length) return null;

  let options = entriesFor(matches.flatMap((name) => cities[name]));
  let narrowed = false;
  if (options.length > 1 && street) {
    // The longest area name found in the street text wins ("Bagong Silangan" beats "Silangan")
    const text = " " + normalizePlace(street) + " ";
    const score = (option) => Math.max(0, ...option.label.split(", ").map((area) => {
      const key = normalizePlace(area);
      return key.length >= 4 && text.includes(" " + key + " ") ? key.length : 0;
    }));
    const best = Math.max(...options.map(score));
    const hits = best ? options.filter((option) => score(option) === best) : [];
    if (hits.length === 1) { options = hits; narrowed = true; }
  }
  return { cityName: matches[0], options, narrowed };
}

// Which provinces have a city with this name? (used when GPS finds a city but not the province)
export function findProvincesForCity(data, city) {
  const query = normalizePlace(city);
  if (!data || !query) return [];
  return Object.keys(data.provinces).filter((province) =>
    Object.keys(data.provinces[province]).some((name) => normalizePlace(name) === query)
  );
}

// Turns what a map service calls the province ("Province of Laguna", "National Capital Region", "NCR")
// into the name used in our dropdown. Returns "" when none of the candidates is a Philippine province.
const PROVINCE_ALIASES = {
  "metro manila": METRO_MANILA,
  "national capital region": METRO_MANILA,
  "ncr": METRO_MANILA,
  "north cotabato": "Cotabato",
  "compostela valley": "Davao de Oro",
  "camsur": "Camarines Sur",
};
export function matchProvince(candidates) {
  const byName = new Map(ALL_PROVINCES.map((province) => [normalizePlace(province), province]));
  for (const candidate of candidates || []) {
    const key = normalizePlace(String(candidate).replace(/\bprovince of\b/i, ""));
    if (PROVINCE_ALIASES[key]) return PROVINCE_ALIASES[key];
    if (byName.has(key)) return byName.get(key);
  }
  return "";
}
