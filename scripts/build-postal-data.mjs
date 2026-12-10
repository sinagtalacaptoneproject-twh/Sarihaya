// ============================================================
// Rebuilds js/data/ph-postal-codes.json (city/municipality -> ZIP codes, by province).
// You do NOT need to run this to use the website; the finished file is already in js/data.
//
// Sources (both MIT licensed, both built from the Philippine Statistics Authority's PSGC list and
// PHLPost's ZIP Code Locator, https://phlpost.gov.ph/zip-code-locator/):
//   * npm  @aivangogh/ph-address   (every city/municipality with its postal codes)
//   * PyPI phzipcodes              (area-level codes for Metro Manila): copy its data/ph_zip_codes.json
//                                  next to this script as phlpost.json
// To rebuild: npm install @aivangogh/ph-address, copy js/config/philippines.js here as philippines.mjs,
// then run  node build-postal-data.mjs  and copy the new ph-postal-codes.json into js/data/.
// Every ZIP is also checked with the same province rules the checkout uses (Metro Manila 0400-1849,
// Mindanao 7000+), so a wrong match in the source cannot reach the form.
// ============================================================
import fs from "node:fs";
import * as a from "@aivangogh/ph-address";
import { ALL_PROVINCES, METRO_MANILA } from "./philippines.mjs";

// same rules as the website (js/utils/validators.js validatePostalCode)
import { MINDANAO } from "./philippines.mjs";
function zipFits(zip, province) {
  const n = Number(zip);
  if (!/^\d{4}$/.test(zip) || n < 400 || n > 9811) return false;
  const inNcr = n >= 1000 && n <= 1849;
  if (province === METRO_MANILA) return n <= 1849;
  if (inNcr) return false;
  return MINDANAO.includes(province) ? n >= 7000 : n < 7000;
}
const key = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const ours = new Map(ALL_PROVINCES.map((p) => [key(p), p]));
const provByCode = new Map();
const unmapped = [];
for (const p of a.getAllProvinces()) {
  const o = ours.get(key(p.name));
  if (o) provByCode.set(p.psgcCode, o); else unmapped.push(p.name);
}
console.log("unmapped provinces:", unmapped);

const ncrRows = [];
const out = {}; // province -> city -> [[zip, area]]
let skipped = [];
const add = (prov, city, zip, area) => {
  ((out[prov] ??= {})[city] ??= []);
  if (!out[prov][city].some((e) => e[0] === zip && e[1] === area)) out[prov][city].push([zip, area]);
};

for (const m of a.getAllMunicipalities()) {
  let prov = provByCode.get(m.provinceCode);
  if (!prov && m.psgcCode.startsWith("13")) prov = METRO_MANILA;
  if (!prov && /isabela city/i.test(m.name)) prov = "Basilan";
  if (!prov) { skipped.push(m.name); continue; }
  const rows = a.getPostalCodesByMunicipality(m.psgcCode);
  const reliable = rows.filter((r) => r.provinceName);
  const use = (reliable.length ? reliable : rows).filter((r) => zipFits(r.postalCode, prov));
  const city = m.name.replace(/^City of /i, "").replace(/\s+/g, " ").trim();
  if (prov === METRO_MANILA) { for (const r of use) ncrRows.push([r.postalCode, r.placeName || city]); continue; }
  for (const r of use) add(prov, city, r.postalCode, r.placeName && r.placeName.toLowerCase() !== city.toLowerCase() ? r.placeName : "");
}
console.log("skipped (no province):", skipped);

// Metro Manila: area-level ZIPs from PHLPost's ZIP Code Locator plus the PSGC rows, filed under their city by ZIP range
const NCR_RANGES = [
  ["Manila", 1000, 1018], ["Quezon City", 1100, 1128], ["Makati City", 1200, 1235], ["Pasay City", 1300, 1309],
  ["Caloocan City", 1400, 1428], ["Valenzuela City", 1440, 1448], ["Valenzuela City", 1469, 1469], ["Malabon City", 1470, 1480],
  ["Navotas City", 1485, 1490], ["San Juan City", 1500, 1504], ["Mandaluyong City", 1550, 1556], ["Pasig City", 1600, 1612],
  ["Pateros", 1620, 1621], ["Taguig City", 1630, 1639], ["Parañaque City", 1700, 1720], ["Las Piñas City", 1740, 1752],
  ["Muntinlupa City", 1770, 1799], ["Marikina City", 1800, 1812],
];
const cityFor = (z) => (NCR_RANGES.find(([, lo, hi]) => z >= lo && z <= hi) || [])[0];
const ph = JSON.parse(fs.readFileSync("phlpost.json", "utf8"));
const all = [];
for (const [area, zips] of Object.entries(ph["NCR (National Capital Region)"]["Metro Manila"])) for (const z of zips) all.push([z, area]);
all.push(...ncrRows);
const byCityZip = {};
for (const [z, rawArea] of all) {
  const c = cityFor(Number(z));
  if (!c) continue;
  const area = rawArea.replace(/\s+/g, " ").replace(/\bCpo\b/g, "CPO").replace(/\bPo\b/g, "PO").replace(/\bPo\b/g, "PO").trim();
  const names = ((byCityZip[c] ??= {})[z] ??= []);
  const k = key(area);
  if (!k || names.some((n) => key(n).startsWith(k) || k.startsWith(key(n)))) {
    // keep the longer of two near-identical spellings
    const idx = names.findIndex((n) => k.startsWith(key(n)) && area.length > n.length);
    if (idx >= 0) names[idx] = area;
    continue;
  }
  names.push(area);
}
for (const [c, zs] of Object.entries(byCityZip)) for (const [z, names] of Object.entries(zs)) add(METRO_MANILA, c, z, names.slice(0, 3).join(", "));

for (const prov of Object.keys(out)) for (const c of Object.keys(out[prov])) {
  const byZip = new Map();
  for (const [z, area] of out[prov][c]) { const l = byZip.get(z) || []; if (area && !l.includes(area)) l.push(area); byZip.set(z, l); }
  out[prov][c] = [...byZip].map(([z, l]) => [z, l.slice(0, 3).join(", ")]);
}
// sort ZIPs, count
let cities = 0, zips = 0;
for (const prov of Object.keys(out)) for (const c of Object.keys(out[prov])) { out[prov][c].sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1])); cities++; zips += out[prov][c].length; }
const missingProv = ALL_PROVINCES.filter((p) => !out[p]);
console.log("provinces with data:", Object.keys(out).length, "missing:", missingProv, "cities:", cities, "zip entries:", zips);
fs.writeFileSync("ph-postal-codes.json", JSON.stringify({ source: "PSGC + PHLPost ZIP Code Locator (via @aivangogh/ph-address and phzipcodes, MIT)", provinces: out }));
console.log("size KB:", (fs.statSync("ph-postal-codes.json").size / 1024).toFixed(1));
