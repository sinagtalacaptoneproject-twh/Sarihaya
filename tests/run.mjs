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

console.log(failures === 0 ? "\nALL TESTS PASSED" : "\n" + failures + " TEST(S) FAILED");
process.exit(failures === 0 ? 0 : 1);
