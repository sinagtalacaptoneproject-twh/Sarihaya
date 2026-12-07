// ============================================================
// Discover page (PUBLIC): browse published artworks with filters.
// The DATABASE filters, sorts and pages the results, so only one small batch is loaded at a time
// (scrolling near the bottom, or "Show more", loads the next batch).
// The header search and the home page categories link here (?q=..., ?category=...).
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createDiscoverCard } from "../components/discoverCard.js";
import { createPager } from "../components/pager.js";
import { getPublishedArtworks, getCategoryCounts } from "../services/artworkService.js";
import { addToCart } from "../services/cartService.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { isValidUuid } from "../utils/validators.js";
import { ROUTES, ROLES, DISCOVER_GROUPS, SORT_OPTIONS, PAGE_SIZE } from "../config/constants.js";
import { renderSiteFooter } from "../components/footer.js";


const $ = (id) => document.getElementById(id);

const controls = {
  search: $("search"),
  priceMin: $("price-min"),
  priceMax: $("price-max"),
  inStock: $("in-stock"),
  commission: $("commission"),
  sort: $("sort"),
};

const SEARCH_DELAY_MS = 350; // wait for the person to stop typing before asking the database
const DEFAULT_SORT = "newest";

let artistFilterId = null; // set when opened from an artist link (?artist=...)
let group = "";            // selected category group ("" = all)
let pager = null;
let searchTimer = null;
let profile = null;
let counts = null;
let toastTimer = null;
let firstLoad = true;

// ---------- Small helpers ----------

function toNumber(value) {
  if (value === "" || value === null) return null;
  const number = Number(value);
  return Number.isNaN(number) || number < 0 ? null : number;
}

function groupByValue(value) {
  return DISCOVER_GROUPS.find((item) => item.value === value) || null;
}

// Old links use a database category ("textile", "painting"): find the group that holds it.
function groupForParam(param) {
  if (!param) return "";
  const match = DISCOVER_GROUPS.find((item) => item.value === param || item.categories.includes(param));
  return match ? match.value : "";
}

function readOptions() {
  const min = toNumber(controls.priceMin.value);
  const max = toNumber(controls.priceMax.value);
  const selected = groupByValue(group);
  return {
    artistId: artistFilterId,
    search: controls.search.value,
    categories: selected ? selected.categories : undefined,
    minPrice: min === null ? undefined : min,
    maxPrice: max === null ? undefined : max,
    inStockOnly: controls.inStock.checked,
    commissionOnly: controls.commission.checked,
    sort: controls.sort.value,
  };
}

function hasActiveFilters() {
  const options = readOptions();
  return Boolean(options.search.trim() || group || options.minPrice !== undefined || options.maxPrice !== undefined || options.inStockOnly || options.commissionOnly);
}

// ---------- Toast ----------

function showToast(message, { href, linkText } = {}) {
  const toast = $("toast");
  toast.replaceChildren(document.createTextNode(message));
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = linkText;
    toast.append(" ", link);
  }
  toast.hidden = false;
  toast.classList.remove("is-visible");
  void toast.offsetWidth;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => { toast.hidden = true; }, 250);
  }, 3800);
}

// ---------- Page address ----------

function saveFiltersInAddress() {
  const params = new URLSearchParams();
  const options = readOptions();
  if (options.search.trim()) params.set("q", options.search.trim());
  if (group) params.set("category", group);
  if (options.minPrice !== undefined) params.set("min", String(options.minPrice));
  if (options.maxPrice !== undefined) params.set("max", String(options.maxPrice));
  if (options.inStockOnly) params.set("stock", "1");
  if (options.commissionOnly) params.set("commission", "1");
  if (options.sort !== DEFAULT_SORT) params.set("sort", options.sort);
  if (artistFilterId) params.set("artist", artistFilterId);
  const query = params.toString();
  window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : ""));
}

// ---------- Category radios ----------

function renderCategories() {
  const list = $("category-options");
  list.replaceChildren();

  const entries = [{ value: "", label: "All", count: counts ? counts.total : null }]
    .concat(DISCOVER_GROUPS.map((item) => ({ value: item.value, label: item.label, count: counts ? counts.counts[item.value] : null })));

  entries.forEach((entry) => {
    const label = document.createElement("label");
    label.className = "radio";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "category";
    input.value = entry.value;
    input.checked = entry.value === group;
    input.addEventListener("change", () => {
      group = entry.value;
      applyFilters();
    });

    const dot = document.createElement("span");
    dot.className = "radio-dot";
    dot.setAttribute("aria-hidden", "true");

    const text = document.createElement("span");
    text.className = "radio-text";
    text.textContent = entry.label;

    const count = document.createElement("span");
    count.className = "radio-count";
    count.textContent = entry.count === null ? "" : String(entry.count);
    if (entry.count !== null) count.setAttribute("aria-label", entry.count + " artworks");

    label.append(input, dot, text, count);
    list.appendChild(label);
  });
}

function syncCategoryRadios() {
  document.querySelectorAll('#category-options input[type="radio"]').forEach((input) => {
    input.checked = input.value === group;
  });
}

// ---------- Sort dropdown (custom, mirrors the hidden <select>) ----------

const sortUi = {
  button: $("sort-button"),
  menu: $("sort-menu"),
  label: $("sort-label"),
};

function setSortOpen(open, focusButton = false) {
  sortUi.menu.hidden = !open;
  sortUi.button.setAttribute("aria-expanded", String(open));
  if (open) {
    const current = sortUi.menu.querySelector('[aria-selected="true"]') || sortUi.menu.firstElementChild;
    if (current) current.focus();
  } else if (focusButton) {
    sortUi.button.focus();
  }
}

function paintSort() {
  const selected = SORT_OPTIONS.find((option) => option.value === controls.sort.value);
  // Show the default as "Sort by" like the design; show the choice once the person picks one
  sortUi.label.textContent = controls.sort.value === DEFAULT_SORT ? "Sort by" : (selected ? selected.label : "Sort by");
  sortUi.button.classList.toggle("is-set", controls.sort.value !== DEFAULT_SORT);
  sortUi.menu.querySelectorAll("li").forEach((item) => {
    item.setAttribute("aria-selected", String(item.dataset.value === controls.sort.value));
  });
}

function buildSort() {
  SORT_OPTIONS.forEach((sort) => {
    const option = document.createElement("option");
    option.value = sort.value;
    option.textContent = sort.label;
    controls.sort.appendChild(option);

    const item = document.createElement("li");
    item.setAttribute("role", "option");
    item.tabIndex = -1;
    item.dataset.value = sort.value;
    item.textContent = sort.label;
    item.addEventListener("click", () => chooseSort(sort.value));
    sortUi.menu.appendChild(item);
  });

  sortUi.button.addEventListener("click", () => setSortOpen(sortUi.menu.hidden));
  sortUi.button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setSortOpen(true);
    }
  });
  sortUi.menu.addEventListener("keydown", (event) => {
    const items = Array.from(sortUi.menu.children);
    const index = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") { event.preventDefault(); items[Math.min(index + 1, items.length - 1)].focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); items[Math.max(index - 1, 0)].focus(); }
    else if (event.key === "Home") { event.preventDefault(); items[0].focus(); }
    else if (event.key === "End") { event.preventDefault(); items[items.length - 1].focus(); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (index >= 0) chooseSort(items[index].dataset.value); }
    else if (event.key === "Escape") { event.preventDefault(); setSortOpen(false, true); }
    else if (event.key === "Tab") setSortOpen(false);
  });
  document.addEventListener("click", (event) => {
    if (!sortUi.menu.hidden && !$("sort-wrap").contains(event.target)) setSortOpen(false);
  });
}

function chooseSort(value) {
  controls.sort.value = value;
  setSortOpen(false, true);
  applyFilters();
}

// ---------- Active filter chips ----------

function buildChips() {
  const options = readOptions();
  const chips = [];
  const selected = groupByValue(group);

  if (options.search.trim()) chips.push({ text: "“" + options.search.trim() + "”", remove: () => { controls.search.value = ""; } });
  if (selected) chips.push({ text: selected.label, remove: () => { group = ""; } });
  if (options.minPrice !== undefined || options.maxPrice !== undefined) {
    const low = options.minPrice !== undefined ? "₱" + options.minPrice : "Any";
    const high = options.maxPrice !== undefined ? "₱" + options.maxPrice : "Any";
    chips.push({ text: low + " to " + high, remove: () => { controls.priceMin.value = ""; controls.priceMax.value = ""; } });
  }
  if (options.commissionOnly) chips.push({ text: "Open for commission", remove: () => { controls.commission.checked = false; } });
  if (options.inStockOnly) chips.push({ text: "In stock", remove: () => { controls.inStock.checked = false; } });

  const wrap = $("chips");
  wrap.replaceChildren();
  chips.forEach((chip) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.setAttribute("aria-label", "Remove filter: " + chip.text);
    const text = document.createElement("span");
    text.textContent = chip.text;
    button.append(text);
    button.insertAdjacentHTML("beforeend", '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>');
    button.addEventListener("click", () => {
      chip.remove();
      syncCategoryRadios();
      applyFilters();
    });
    wrap.appendChild(button);
  });
  wrap.hidden = chips.length === 0;

  const active = chips.length > 0;
  $("clear-all").disabled = !active;
  $("filter-dot").hidden = !active;
  $("clear-search").hidden = controls.search.value === "";
  $("results-heading").textContent = selected && !options.search.trim() ? selected.label : (options.search.trim() ? "Results for “" + options.search.trim() + "”" : "All Products");
}

// ---------- Applying filters ----------

function priceIsValid() {
  const min = toNumber(controls.priceMin.value);
  const max = toNumber(controls.priceMax.value);
  const hint = $("price-hint");
  const bad = min !== null && max !== null && min > max;
  hint.textContent = bad ? "The lowest price is higher than the highest." : "";
  controls.priceMin.setAttribute("aria-invalid", String(bad));
  controls.priceMax.setAttribute("aria-invalid", String(bad));
  return !bad;
}

function applyFilters() {
  buildChips();
  if (!priceIsValid()) return;
  saveFiltersInAddress();
  paintSort();
  pager.reset();
  if (!firstLoad) {
    const top = $("results").getBoundingClientRect().top;
    if (top < 0) window.scrollTo({ top: window.scrollY + top - 90, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
}

function applyFiltersSoon() {
  buildChips();
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(applyFilters, SEARCH_DELAY_MS);
}

function resetFilters() {
  controls.search.value = "";
  controls.priceMin.value = "";
  controls.priceMax.value = "";
  controls.inStock.checked = false;
  controls.commission.checked = false;
  controls.sort.value = DEFAULT_SORT;
  group = "";
  syncCategoryRadios();
  applyFilters();
}

// ---------- Loading, skeletons and the empty state ----------

function buildSkeletons() {
  const list = $("skeletons");
  for (let i = 0; i < 6; i++) {
    const item = document.createElement("li");
    item.className = "dcard-item";
    item.innerHTML = '<div class="dcard dcard--skeleton"><div class="dcard-media"></div><div class="dcard-body"><span></span><span></span><span></span></div></div>';
    list.appendChild(item);
  }
}

async function fetchPage({ from, limit, signal }) {
  if (from === 0) {
    $("skeletons").hidden = false;
    $("empty-state").hidden = true;
  }
  const result = await getPublishedArtworks({ ...readOptions(), from, limit, signal });
  if (result.aborted) return { items: [], hasMore: false, error: null, aborted: true };

  $("skeletons").hidden = true;
  firstLoad = false;

  if (from === 0 && artistFilterId && result.artworks.length > 0) {
    $("filter-text").textContent = "Showing artworks by " + result.artworks[0].artist_name + ". ";
    $("clear-filter").href = ROUTES.shop;
    $("filter-note").hidden = false;
  }
  if (from === 0) $("empty-state").hidden = !(result.artworks.length === 0 && !result.error);

  return { items: result.artworks, hasMore: result.hasMore, error: result.error, aborted: false };
}

// ---------- Cards: add to cart and hearts ----------

async function handleAddToCart(artwork, button) {
  if (!profile) {
    window.location.href = buildLoginUrl(window.location.pathname + window.location.search);
    return;
  }
  if (profile.role === ROLES.ADMIN) {
    showToast("Admin accounts can’t buy artworks.");
    return;
  }
  const original = button.innerHTML;
  button.disabled = true;
  button.classList.add("is-busy");
  button.textContent = "Adding...";

  const { error } = await addToCart({ artworkId: artwork.id, quantity: 1, stock: artwork.stock });

  button.classList.remove("is-busy");
  if (error) {
    button.disabled = false;
    button.innerHTML = original;
    showToast(error);
    return;
  }
  button.classList.add("is-done");
  button.textContent = "Added";
  showToast(artwork.title + " is in your cart.", { href: ROUTES.cart, linkText: "View cart" });
  window.setTimeout(() => {
    button.disabled = false;
    button.classList.remove("is-done");
    button.innerHTML = original;
  }, 2200);
}

function handleSavedChange(artwork, saved) {
  showToast(saved ? "Saved " + artwork.title + "." : "Removed " + artwork.title + " from saved.");
}

// ---------- Filters drawer (small screens) ----------

const isSmallScreen = () => window.matchMedia("(max-width: 900px)").matches;

// The menu button in the search bar: opens the drawer on small screens, hides/shows the sidebar on large ones.
function toggleFilters() {
  if (isSmallScreen()) {
    setDrawer(!$("filters-panel").classList.contains("is-open"));
    return;
  }
  const collapsed = document.body.classList.toggle("filters-collapsed");
  $("open-filters").setAttribute("aria-expanded", String(!collapsed));
  $("open-filters").setAttribute("aria-label", collapsed ? "Show filters" : "Hide filters");
}

function setDrawer(open) {
  document.body.classList.toggle("drawer-open", open);
  $("filters-panel").classList.toggle("is-open", open);
  $("drawer-backdrop").hidden = !open;
  $("open-filters").setAttribute("aria-expanded", String(open));
  if (open) $("close-drawer").focus();
  else if (isSmallScreen()) $("open-filters").focus();
}

// ---------- Keep scrolling: load the next batch near the bottom ----------

function watchBottom() {
  if (!("IntersectionObserver" in window)) return;
  const button = $("more-button");
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.some((entry) => entry.isIntersecting);
    if (visible && !button.hidden && !button.disabled && !$("artworks-error").textContent) button.click();
  }, { rootMargin: "500px 0px" });
  observer.observe(button);
}

// ---------- Start ----------

async function init() {
  profile = await setupPublicPage(ROUTES.shop);
  renderSiteFooter();

  buildSort();
  buildSkeletons();

  // Start values from the page address (search box, home page categories, artist links, shared links)
  const params = new URLSearchParams(window.location.search);
  controls.search.value = params.get("q") || "";
  group = groupForParam(params.get("category"));
  controls.priceMin.value = params.get("min") || "";
  controls.priceMax.value = params.get("max") || "";
  controls.inStock.checked = params.get("stock") === "1";
  controls.commission.checked = params.get("commission") === "1";
  controls.sort.value = SORT_OPTIONS.some((sort) => sort.value === params.get("sort")) ? params.get("sort") : DEFAULT_SORT;
  artistFilterId = isValidUuid(params.get("artist")) ? params.get("artist") : null;

  renderCategories();
  paintSort();
  buildChips();

  pager = createPager({
    listElement: $("artwork-list"),
    statusElement: $("artworks-status"),
    errorElement: $("artworks-error"),
    moreButton: $("more-button"),
    pageSize: PAGE_SIZE.artworks,
    fetchPage,
    renderItem: createDiscoverCard({ onAddToCart: handleAddToCart, onSavedChange: handleSavedChange }),
    emptyText: "",
    countText: (shown, hasMore) => shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? " so far" : ""),
  });

  controls.search.addEventListener("input", applyFiltersSoon);
  controls.search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { window.clearTimeout(searchTimer); applyFilters(); }
    if (event.key === "Escape" && controls.search.value) { controls.search.value = ""; applyFilters(); }
  });
  $("clear-search").addEventListener("click", () => { controls.search.value = ""; controls.search.focus(); applyFilters(); });
  controls.priceMin.addEventListener("input", applyFiltersSoon);
  controls.priceMax.addEventListener("input", applyFiltersSoon);
  [controls.inStock, controls.commission].forEach((control) => control.addEventListener("change", applyFilters));
  $("filters-form").addEventListener("submit", (event) => event.preventDefault());
  $("clear-all").addEventListener("click", resetFilters);
  $("empty-reset").addEventListener("click", resetFilters);

  $("open-filters").addEventListener("click", toggleFilters);
  $("open-filters").setAttribute("aria-expanded", String(!isSmallScreen()));
  $("close-drawer").addEventListener("click", () => setDrawer(false));
  $("show-results").addEventListener("click", () => setDrawer(false));
  $("drawer-backdrop").addEventListener("click", () => setDrawer(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("filters-panel").classList.contains("is-open")) setDrawer(false);
    // "/" jumps to the search box (unless already typing somewhere)
    if (event.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      event.preventDefault();
      controls.search.focus();
    }
  });
  window.matchMedia("(min-width: 901px)").addEventListener("change", (event) => { if (event.matches) setDrawer(false); });

  watchBottom();
  pager.reset();

  // Category counts arrive after the first results (they are only labels)
  getCategoryCounts(DISCOVER_GROUPS).then((result) => {
    counts = result;
    renderCategories();
  }).catch(() => { });
}

init();
