import "./register.mjs";
const base = new URL("../js/", import.meta.url).href;
const stub = await import("./stub-supabase.mjs");
const svc = await import(base + "services/artworkService.js");

let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };

// 1. LIKE escaping
check("escapeLike escapes % _ and backslash", svc.escapeLike("a%b_c\\d") === "a\\%b\\_c\\\\d", svc.escapeLike("a%b_c\\d"));
check("escapeLike trims and limits length", svc.escapeLike("  " + "x".repeat(100)).length === 60);

// 2. Shop query is built for the database (filters, sort, range)
stub.setRows(Array.from({ length: 13 }, (_, i) => ({ id: "id" + i })));
const result = await svc.getPublishedArtworks({
  search: "Water_color%", category: "painting", minPrice: 100, maxPrice: 500,
  commissionOnly: true, inStockOnly: true, sort: "price-low", from: 12, limit: 12,
});
const steps = stub.calls[stub.calls.length - 1].steps.map((s) => s.map((x) => (typeof x === "object" ? JSON.stringify(x) : x)).join(" "));
const has = (text) => steps.some((s) => s === text);
check("reads the public view", stub.calls[stub.calls.length - 1].table === "public_artworks");
check("filters category", has("eq category painting"));
check("filters min price", has("gte price 100"));
check("filters max price", has("lte price 500"));
check("filters commission artists", has("eq artist_open_for_commission true"));
check("filters in stock", has("gt stock 0"));
check("search is escaped and lowercase", has("ilike search_text %water\\_color\\%%"), steps.join(" | "));
check("sorts by price then id (stable pages)", has('order price {"ascending":true}') && has('order id {"ascending":true}'));
check("asks for one extra row (range 12..24)", has("range 12 24"));
check("hasMore true when an extra row comes back", result.hasMore === true && result.artworks.length === 12);

stub.setRows(Array.from({ length: 5 }, (_, i) => ({ id: "id" + i })));
const last = await svc.getPublishedArtworks({ from: 0, limit: 12 });
check("hasMore false on the last page", last.hasMore === false && last.artworks.length === 5);

// 3. List queries only ask for what a card needs
const cardSelect = stub.calls[stub.calls.length - 1].steps.find((s) => s[0] === "select")[1];
check("list does not download long descriptions", !cardSelect.includes("description") && cardSelect.includes("thumb_path"), cardSelect);

// 4. Thumbnail choice
check("uses the small preview when there is one", svc.getArtworkThumbUrl({ thumb_path: "a/b-t.webp", image_path: "a/b.webp" }).includes("b-t.webp"));
check("falls back to the full picture", svc.getArtworkThumbUrl({ image_path: "a/b.webp" }).includes("b.webp"));
check("no picture gives null", svc.getArtworkThumbUrl({}) === null);

// 5. Artists list
stub.setRows([{ id: "a1" }]);
await svc.getArtists({ search: "mar", commissionOnly: true, sort: "popular", from: 0, limit: 12 });
const artistSteps = stub.calls[stub.calls.length - 1].steps.map((s) => s.join(" "));
check("artists: only those with artworks", artistSteps.includes("gt artwork_count 0"));
check("artists: name search", artistSteps.includes("ilike full_name %mar%"));
check("artists: popular sort", artistSteps.some((s) => s.startsWith("order sold_count")));

// 6. Pager: stale answers are ignored, hasMore controls the button
globalThis.document = { createDocumentFragment: () => { const kids = []; return { appendChild: (k) => kids.push(k), kids }; } };
const { createPager } = await import(base + "components/pager.js");
function fakeList() { const items = []; return { items, replaceChildren() { items.length = 0; }, appendChild(fragment) { items.push(...fragment.kids); } }; }
function fakeButton() { const listeners = {}; return { hidden: true, disabled: false, textContent: "", addEventListener: (e, f) => (listeners[e] = f), click: () => listeners.click() }; }
const list = fakeList(); const status = { textContent: "" }; const button = fakeButton(); const errorEl = { textContent: "" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = 0;
const pager = createPager({
  listElement: list, statusElement: status, errorElement: errorEl, moreButton: button, pageSize: 2,
  fetchPage: async ({ from, limit }) => {
    calls++;
    const mine = calls;
    if (mine === 1) await sleep(60);            // the first request is slow
    const all = ["a", "b", "c", "d", "e"];
    const items = all.slice(from, from + limit);
    return { items: mine === 1 ? ["STALE"] : items, hasMore: from + limit < all.length, error: null };
  },
  renderItem: (x) => x, emptyText: "none",
});
const slow = pager.reset();       // slow request starts
await sleep(5);
await pager.reset();              // newer request finishes first
await slow;                       // old answer arrives late
check("pager ignores a stale slow answer", !list.items.includes("STALE") && list.items.join("") === "ab", list.items.join(","));
check("pager shows the Show more button when there is more", button.hidden === false);
await pager.loadMore();
check("pager appends the next batch", list.items.join("") === "abcd", list.items.join(","));
await pager.loadMore();
check("pager hides the button on the last page", button.hidden === true && list.items.join("") === "abcde");

// 7. Philippine delivery details (checkout)
const val = await import(base + "utils/validators.js");
const ph = await import(base + "config/philippines.js");
check("PH: 82 provinces plus Metro Manila", ph.ALL_PROVINCES.length === 83 && new Set(ph.ALL_PROVINCES).size === 83, String(ph.ALL_PROVINCES.length));
check("PH phone: mobile in 3 styles", ["0917 123 4567", "+63 917 123 4567", "917-123-4567"].every((n) => val.normalizePhPhone(n) === "09171234567"));
check("PH phone: landlines with area code", val.normalizePhPhone("(02) 8123-4567") === "0281234567" && val.normalizePhPhone("032 123 4567") === "0321234567");
check("PH phone: rejects short, foreign and text", ["0917 123", "+1 415 555 2671", "0917abc4567", "12345"].every((n) => val.normalizePhPhone(n) === ""));
check("PH phone: tidy display format", val.formatPhPhone("+639171234567") === "0917 123 4567" && val.formatPhPhone("0281234567") === "02 8123 4567");
// the database uses the same pattern (database/orders.sql)
const dbPhone = /^([+]?63|0)?(9[0-9]{9}|2[0-9]{8}|[3-8][0-9]{8})$/;
check("PH phone: database pattern agrees with the website", ["0917 123 4567", "+63 917 123 4567", "02 8123 4567", "032 123 4567", "0917 123", "+1 415 555 2671"].every((n) => dbPhone.test(n.replace(/[\s().-]/g, "")) === (val.normalizePhPhone(n) !== "")));
check("PH province: must be on the list", val.validateProvince("Cebu") === "" && val.validateProvince("Metro Manila") === "" && val.validateProvince("Texas") !== "" && val.validateProvince("") !== "");
check("PH postal: 4 digits in range 0400-9811", val.validatePostalCode("4027") === "" && val.validatePostalCode("0000") !== "" && val.validatePostalCode("9999") !== "" && val.validatePostalCode("12a4") !== "");
check("PH postal: Metro Manila fits 1000-1849 only", val.validatePostalCode("1100", "Metro Manila") === "" && val.validatePostalCode("4000", "Metro Manila") !== "" && val.validatePostalCode("1100", "Laguna") !== "");
check("PH postal: Mindanao 7000+ and others below", val.validatePostalCode("8000", "Davao del Sur") === "" && val.validatePostalCode("6000", "Davao del Sur") !== "" && val.validatePostalCode("6000", "Cebu") === "" && val.validatePostalCode("8000", "Cebu") !== "");
check("PH street: real address passes, junk fails", val.validateAddressLine("Blk 5 Lot 12 Sampaguita St., Brgy. San Isidro") === "" && ["aaaaaaa", "12345", "Poblacion", "???????"].every((t) => val.validateAddressLine(t) !== ""));
check("PH city and name: letters only", val.validateCity("Dasmariñas") === "" && val.validateCity("Manila123") !== "" && val.validateRecipientName("Juan dela Cruz Jr.") === "" && val.validateRecipientName("J123") !== "");

// 8. Automatic postal code (PHLPost list) and location lookup
import { readFileSync } from "node:fs";
const postal = await import(base + "utils/phPostal.js");
const zipData = JSON.parse(readFileSync(new URL("../js/data/ph-postal-codes.json", import.meta.url), "utf8"));
const everyZip = [];
Object.entries(zipData.provinces).forEach(([province, cities]) => Object.values(cities).forEach((list) => list.forEach(([zip]) => everyZip.push([zip, province]))));
check("ZIP data: every province has cities", ph.ALL_PROVINCES.every((name) => zipData.provinces[name] && Object.keys(zipData.provinces[name]).length > 0));
check("ZIP data: 1,600+ places, none rejected by the website's own postal rules", everyZip.length > 1600 && everyZip.every(([zip, province]) => val.validatePostalCode(zip, province) === ""), String(everyZip.length));
const zipOf = (province, city, street) => { const r = postal.findPostalOptions(zipData, province, city, street); return r ? r.options.map((o) => o.zip).join(",") : null; };
check("ZIP: big cities", zipOf("Cebu", "Cebu City") === "6000" && zipOf("Davao del Sur", "Davao City") === "8000" && zipOf("Benguet", "Baguio City") === "2600");
check("ZIP: spelling variants (Sta., ñ, 'City')", zipOf("Laguna", "Sta. Rosa") === "4026" && zipOf("Cavite", "Dasmarinas") === "4114" && zipOf("Laguna", "Calamba City") === zipOf("Laguna", "Calamba"));
check("ZIP: unknown city gives no answer", zipOf("Cebu", "Narnia") === null && zipOf("Cebu", "") === null);
check("ZIP: Metro Manila cities with several codes", postal.findPostalOptions(zipData, "Metro Manila", "Quezon City").options.length > 10 && zipOf("Metro Manila", "Taguig", "Bonifacio Global City") === "1635");
check("ZIP: the barangay picks the code (longest name wins)", zipOf("Metro Manila", "Quezon City", "Blk 3 Brgy. Bagong Silangan") === "1119");
check("Province from a map service", postal.matchProvince(["Province of Laguna"]) === "Laguna" && postal.matchProvince(["National Capital Region"]) === "Metro Manila" && postal.matchProvince(["Calabarzon", "Cavite"]) === "Cavite" && postal.matchProvince(["Texas"]) === "");

console.log(failures === 0 ? "\nALL TESTS PASSED" : "\n" + failures + " TEST(S) FAILED");
process.exit(failures === 0 ? 0 : 1);

console.log(failures === 0 ? "\nALL TESTS PASSED" : "\n" + failures + " TEST(S) FAILED");
process.exit(failures === 0 ? 0 : 1);
