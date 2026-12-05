// ============================================================
// Shop page (PUBLIC): browse published artworks with filters.
// The DATABASE filters, sorts and pages the results, so only one small batch is loaded at a time
// ("Show more" loads the next batch). This keeps the page fast with a very large catalog.
// The header search and the home page categories link here (?q=..., ?category=...).
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createArtworkCard } from "../components/artworkCard.js";
import { createPager } from "../components/pager.js";
import { getPublishedArtworks } from "../services/artworkService.js";
import { isValidUuid } from "../utils/validators.js";
import { ROUTES, ARTWORK_CATEGORIES, SORT_OPTIONS, PAGE_SIZE } from "../config/constants.js";

const controls = {
  search: document.getElementById("search"),
  category: document.getElementById("category"),
  priceMin: document.getElementById("price-min"),
  priceMax: document.getElementById("price-max"),
  inStock: document.getElementById("in-stock"),
  commission: document.getElementById("commission"),
  sort: document.getElementById("sort"),
};

const SEARCH_DELAY_MS = 350; // wait for the person to stop typing before asking the database

let artistFilterId = null; // set when opened from an artist link (?artist=...)
let pager = null;
let searchTimer = null;

// Turn a text box value into a number, or null when empty or not a number.
function toNumber(value) {
  if (value === "" || value === null) return null;
  const number = Number(value);
  return Number.isNaN(number) || number < 0 ? null : number;
}

// What the database should filter by, read from the controls.
function readOptions() {
  const min = toNumber(controls.priceMin.value);
  const max = toNumber(controls.priceMax.value);
  return {
    artistId: artistFilterId,
    search: controls.search.value,
    category: controls.category.value,
    minPrice: min === null ? undefined : min,
    maxPrice: max === null ? undefined : max,
    inStockOnly: controls.inStock.checked,
    commissionOnly: controls.commission.checked,
    sort: controls.sort.value,
  };
}

// Keep the chosen filters in the page address, so a refresh or a shared link shows the same results.
function saveFiltersInAddress() {
  const params = new URLSearchParams();
  const options = readOptions();
  if (options.search.trim()) params.set("q", options.search.trim());
  if (options.category) params.set("category", options.category);
  if (options.minPrice !== undefined) params.set("min", String(options.minPrice));
  if (options.maxPrice !== undefined) params.set("max", String(options.maxPrice));
  if (options.inStockOnly) params.set("stock", "1");
  if (options.commissionOnly) params.set("commission", "1");
  if (options.sort !== "newest") params.set("sort", options.sort);
  if (artistFilterId) params.set("artist", artistFilterId);

  const query = params.toString();
  window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : ""));
}

// Load the first page again with the current filters.
function applyFilters() {
  saveFiltersInAddress();
  pager.reset();
}

// Typing waits a moment; everything else applies straight away.
function applyFiltersSoon() {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(applyFilters, SEARCH_DELAY_MS);
}

function resetFilters() {
  controls.search.value = "";
  controls.category.value = "";
  controls.priceMin.value = "";
  controls.priceMax.value = "";
  controls.inStock.checked = false;
  controls.commission.checked = false;
  controls.sort.value = "newest";
  applyFilters();
}

// The pager asks for one batch at a time.
async function fetchPage({ from, limit, signal }) {
  const result = await getPublishedArtworks({ ...readOptions(), from, limit, signal });

  // When opened from an artist link, say whose artworks these are
  if (from === 0 && artistFilterId && result.artworks.length > 0) {
    document.getElementById("filter-text").textContent = "Showing artworks by " + result.artworks[0].artist_name + ". ";
    document.getElementById("clear-filter").href = ROUTES.shop;
    document.getElementById("filter-note").hidden = false;
  }
  return { items: result.artworks, hasMore: result.hasMore, error: result.error, aborted: result.aborted };
}

async function init() {
  await setupPublicPage(ROUTES.shop);

  ARTWORK_CATEGORIES.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.value;
    option.textContent = category.label;
    controls.category.appendChild(option);
  });
  SORT_OPTIONS.forEach((sort) => {
    const option = document.createElement("option");
    option.value = sort.value;
    option.textContent = sort.label;
    controls.sort.appendChild(option);
  });

  // Start values from the page address (search box, home page categories, artist links, shared links)
  const params = new URLSearchParams(window.location.search);
  controls.search.value = params.get("q") || "";
  if (ARTWORK_CATEGORIES.some((category) => category.value === params.get("category"))) controls.category.value = params.get("category");
  controls.priceMin.value = params.get("min") || "";
  controls.priceMax.value = params.get("max") || "";
  controls.inStock.checked = params.get("stock") === "1";
  controls.commission.checked = params.get("commission") === "1";
  if (SORT_OPTIONS.some((sort) => sort.value === params.get("sort"))) controls.sort.value = params.get("sort");
  artistFilterId = isValidUuid(params.get("artist")) ? params.get("artist") : null;

  pager = createPager({
    listElement: document.getElementById("artwork-list"),
    statusElement: document.getElementById("artworks-status"),
    errorElement: document.getElementById("artworks-error"),
    moreButton: document.getElementById("more-button"),
    pageSize: PAGE_SIZE.artworks,
    fetchPage,
    renderItem: createArtworkCard,
    emptyText: "No artworks match your filters. Try changing or resetting them.",
    countText: (shown, hasMore) => "Showing " + shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });

  controls.search.addEventListener("input", applyFiltersSoon);
  controls.priceMin.addEventListener("input", applyFiltersSoon);
  controls.priceMax.addEventListener("input", applyFiltersSoon);
  [controls.category, controls.inStock, controls.commission, controls.sort].forEach((control) => control.addEventListener("change", applyFilters));
  document.getElementById("filters-form").addEventListener("submit", (event) => event.preventDefault());
  document.getElementById("reset-filters").addEventListener("click", resetFilters);

  pager.reset();
}

init();
