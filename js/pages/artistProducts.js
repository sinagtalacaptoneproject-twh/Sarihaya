// ============================================================
// "Products" tab of an artist portfolio: the artist's pieces that can be bought now.
// Same building blocks as the Discover page (filters, search, sort, gold cards with hearts and
// "Add to cart"), but every query is limited to this one artist, and sold-out work is hidden
// until the visitor switches "Include sold out" on.
//   initProducts({ artist, profile, goToTab }) -> { closeDrawer }   (call once, when the tab is first opened)
// ============================================================
import { createDiscoverCard } from "../components/discoverCard.js";
import { createPager } from "../components/pager.js";
import { createSortMenu } from "../components/sortMenu.js";
import { createQuickAdd } from "../components/quickAdd.js";
import { showToast } from "../components/toast.js";
import { getPublishedArtworks, getCategoryCounts } from "../services/artworkService.js";
import { DISCOVER_GROUPS, SORT_OPTIONS, PAGE_SIZE } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const DEFAULT_SORT = "newest";
const SEARCH_DELAY_MS = 350;

export function initProducts({ artist, profile }) {
  const controls = {
    search: $("pr-search"),
    priceMin: $("pr-price-min"),
    priceMax: $("pr-price-max"),
    sold: $("pr-sold"),
  };

  let group = "";
  let counts = null;
  let searchTimer = null;
  let firstLoad = true;
  let pager = null;
  let sortMenu = null;

  const firstName = (artist.full_name || "this artist").split(" ")[0];
  $("pr-sub").textContent = "Handmade pieces from " + (artist.full_name || "this artist") + ", ready to ship.";

  // ---------- Helpers ----------

  const toNumber = (value) => {
    if (value === "" || value === null) return null;
    const number = Number(value);
    return Number.isNaN(number) || number < 0 ? null : number;
  };
  const groupByValue = (value) => DISCOVER_GROUPS.find((item) => item.value === value) || null;

  function readOptions() {
    const min = toNumber(controls.priceMin.value);
    const max = toNumber(controls.priceMax.value);
    const selected = groupByValue(group);
    return {
      artistId: artist.id,
      search: controls.search.value,
      categories: selected ? selected.categories : undefined,
      minPrice: min === null ? undefined : min,
      maxPrice: max === null ? undefined : max,
      inStockOnly: !controls.sold.checked,
      sort: sortMenu ? sortMenu.value() : DEFAULT_SORT,
    };
  }

  function activeFilterCount() {
    const options = readOptions();
    return [
      options.search.trim(), group, options.minPrice !== undefined || options.maxPrice !== undefined, controls.sold.checked,
    ].filter(Boolean).length;
  }

  // ---------- Category radios (only categories this artist actually has) ----------

  function renderCategories() {
    const list = $("pr-category-options");
    list.replaceChildren();

    const visible = DISCOVER_GROUPS.filter((item) => !counts || counts.counts[item.value] > 0 || item.value === group);
    const entries = [{ value: "", label: "All", count: counts ? counts.total : null }]
      .concat(visible.map((item) => ({ value: item.value, label: item.label, count: counts ? counts.counts[item.value] : null })));

    entries.forEach((entry) => {
      const label = document.createElement("label");
      label.className = "radio";

      const input = document.createElement("input");
      input.type = "radio";
      input.name = "pr-category";
      input.value = entry.value;
      input.checked = entry.value === group;
      input.addEventListener("change", () => { group = entry.value; applyFilters(); });

      const dot = document.createElement("span");
      dot.className = "radio-dot";
      dot.setAttribute("aria-hidden", "true");

      const text = document.createElement("span");
      text.className = "radio-text";
      text.textContent = entry.label;

      const count = document.createElement("span");
      count.className = "radio-count";
      count.textContent = entry.count === null ? "" : String(entry.count);

      label.append(input, dot, text, count);
      list.appendChild(label);
    });
  }

  function syncCategoryRadios() {
    document.querySelectorAll('#pr-category-options input[type="radio"]').forEach((input) => {
      input.checked = input.value === group;
    });
  }

  function loadCounts() {
    getCategoryCounts(DISCOVER_GROUPS, { artistId: artist.id, inStockOnly: !controls.sold.checked })
      .then((result) => {
        counts = result;
        if (group && result.counts[group] === 0) group = ""; // the chosen category emptied out
        renderCategories();
      })
      .catch(() => {});
  }

  // ---------- Active filter chips ----------

  function buildChips() {
    const options = readOptions();
    const selected = groupByValue(group);
    const chips = [];

    if (options.search.trim()) chips.push({ text: "“" + options.search.trim() + "”", remove: () => { controls.search.value = ""; } });
    if (selected) chips.push({ text: selected.label, remove: () => { group = ""; } });
    if (options.minPrice !== undefined || options.maxPrice !== undefined) {
      const low = options.minPrice !== undefined ? "₱" + options.minPrice : "Any";
      const high = options.maxPrice !== undefined ? "₱" + options.maxPrice : "Any";
      chips.push({ text: low + " to " + high, remove: () => { controls.priceMin.value = ""; controls.priceMax.value = ""; } });
    }
    if (controls.sold.checked) chips.push({ text: "Including sold out", remove: () => { controls.sold.checked = false; } });

    const wrap = $("pr-chips");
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
        const wasSold = chip.text === "Including sold out";
        chip.remove();
        syncCategoryRadios();
        if (wasSold) loadCounts();
        applyFilters();
      });
      wrap.appendChild(button);
    });
    wrap.hidden = chips.length === 0;

    $("pr-clear-all").disabled = chips.length === 0;
    $("pr-filter-dot").hidden = chips.length === 0;
    $("pr-clear-search").hidden = controls.search.value === "";
    $("pr-results-heading").textContent = options.search.trim()
      ? "Results for “" + options.search.trim() + "”"
      : (selected ? selected.label : "All products");
  }

  // ---------- Applying filters ----------

  function priceIsValid() {
    const min = toNumber(controls.priceMin.value);
    const max = toNumber(controls.priceMax.value);
    const bad = min !== null && max !== null && min > max;
    $("pr-price-hint").textContent = bad ? "The lowest price is higher than the highest." : "";
    controls.priceMin.setAttribute("aria-invalid", String(bad));
    controls.priceMax.setAttribute("aria-invalid", String(bad));
    return !bad;
  }

  function applyFilters() {
    buildChips();
    if (!priceIsValid()) return;
    if (sortMenu) sortMenu.paint();
    pager.reset();
    if (!firstLoad) {
      const top = $("pr-results").getBoundingClientRect().top;
      if (top < 0) {
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: window.scrollY + top - 120, behavior: calm ? "auto" : "smooth" });
      }
    }
  }

  function applyFiltersSoon() {
    buildChips();
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(applyFilters, SEARCH_DELAY_MS);
  }

  function resetFilters() {
    const hadSold = controls.sold.checked;
    controls.search.value = "";
    controls.priceMin.value = "";
    controls.priceMax.value = "";
    controls.sold.checked = false;
    sortMenu.set(DEFAULT_SORT);
    group = "";
    syncCategoryRadios();
    if (hadSold) loadCounts();
    applyFilters();
  }

  // ---------- Loading, skeletons, empty state ----------

  function buildSkeletons() {
    const list = $("pr-skeletons");
    for (let i = 0; i < 6; i++) {
      const item = document.createElement("li");
      item.className = "dcard-item";
      item.innerHTML = '<div class="dcard dcard--skeleton"><div class="dcard-media"></div><div class="dcard-body"><span></span><span></span><span></span></div></div>';
      list.appendChild(item);
    }
  }

  function showEmpty(filtered) {
    $("pr-empty-title").textContent = filtered ? "No products match yet" : "Nothing is on the shelf right now";
    $("pr-empty-text").textContent = filtered
      ? "Try a different word, widen the price range, or start fresh."
      : firstName + " has no pieces available at the moment. See the collection for past work, or ask about a commission.";
    $("pr-empty-reset").hidden = !filtered;
    $("pr-empty-collection").hidden = filtered;
    $("pr-empty").hidden = false;
  }

  async function fetchPage({ from, limit, signal }) {
    if (from === 0) {
      $("pr-skeletons").hidden = false;
      $("pr-empty").hidden = true;
    }
    const result = await getPublishedArtworks({ ...readOptions(), from, limit, signal });
    if (result.aborted) return { items: [], hasMore: false, error: null, aborted: true };

    $("pr-skeletons").hidden = true;
    firstLoad = false;
    if (from === 0 && result.artworks.length === 0 && !result.error) showEmpty(activeFilterCount() > 0);
    return { items: result.artworks, hasMore: result.hasMore, error: result.error, aborted: false };
  }

  // ---------- Filters drawer (small screens) / collapse (large screens) ----------

  const isSmallScreen = () => window.matchMedia("(max-width: 900px)").matches;
  const layout = $("pr-layout");
  const panel = $("pr-filters-panel");

  function setDrawer(open) {
    document.body.classList.toggle("drawer-open", open);
    panel.classList.toggle("is-open", open);
    $("pr-drawer-backdrop").hidden = !open;
    $("pr-open-filters").setAttribute("aria-expanded", String(open));
    if (open) $("pr-close-drawer").focus();
    else if (isSmallScreen()) $("pr-open-filters").focus();
  }

  function toggleFilters() {
    if (isSmallScreen()) { setDrawer(!panel.classList.contains("is-open")); return; }
    const collapsed = layout.classList.toggle("is-collapsed");
    $("pr-open-filters").setAttribute("aria-expanded", String(!collapsed));
    $("pr-open-filters").setAttribute("aria-label", collapsed ? "Show filters" : "Hide filters");
  }

  // ---------- Keep scrolling: load the next batch near the bottom ----------

  function watchBottom() {
    if (!("IntersectionObserver" in window)) return;
    const button = $("pr-more");
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !button.hidden && !button.disabled && !$("pr-error").textContent) button.click();
    }, { rootMargin: "400px 0px" });
    observer.observe(button);
  }

  // ---------- Start ----------

  sortMenu = createSortMenu({
    wrap: $("pr-sort-wrap"),
    select: $("pr-sort"),
    button: $("pr-sort-button"),
    menu: $("pr-sort-menu"),
    label: $("pr-sort-label"),
    options: SORT_OPTIONS,
    defaultValue: DEFAULT_SORT,
    onChange: applyFilters,
  });

  buildSkeletons();
  renderCategories();
  buildChips();

  pager = createPager({
    listElement: $("pr-list"),
    statusElement: $("pr-status"),
    errorElement: $("pr-error"),
    moreButton: $("pr-more"),
    pageSize: PAGE_SIZE.artworks,
    fetchPage,
    renderItem: createDiscoverCard({
      onAddToCart: createQuickAdd(profile),
      onSavedChange: (artwork, saved) => showToast(saved ? "Saved " + artwork.title + "." : "Removed " + artwork.title + " from saved."),
    }),
    emptyText: "",
    countText: (shown, hasMore) => shown + " product" + (shown === 1 ? "" : "s") + (hasMore ? " so far" : ""),
  });

  controls.search.addEventListener("input", applyFiltersSoon);
  controls.search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); window.clearTimeout(searchTimer); applyFilters(); }
    if (event.key === "Escape" && controls.search.value) { controls.search.value = ""; applyFilters(); }
  });
  $("pr-clear-search").addEventListener("click", () => { controls.search.value = ""; controls.search.focus(); applyFilters(); });
  controls.priceMin.addEventListener("input", applyFiltersSoon);
  controls.priceMax.addEventListener("input", applyFiltersSoon);
  controls.sold.addEventListener("change", () => { loadCounts(); applyFilters(); });
  $("pr-filters-form").addEventListener("submit", (event) => event.preventDefault());
  $("pr-clear-all").addEventListener("click", resetFilters);
  $("pr-empty-reset").addEventListener("click", resetFilters);

  $("pr-open-filters").addEventListener("click", toggleFilters);
  $("pr-open-filters").setAttribute("aria-expanded", String(!isSmallScreen()));
  $("pr-close-drawer").addEventListener("click", () => setDrawer(false));
  $("pr-show-results").addEventListener("click", () => setDrawer(false));
  $("pr-drawer-backdrop").addEventListener("click", () => setDrawer(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && panel.classList.contains("is-open")) setDrawer(false);
    // "/" jumps to the search box (unless already typing, and only while this tab is open)
    if (event.key === "/" && !$("panel-products").hidden && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      event.preventDefault();
      controls.search.focus();
    }
  });
  window.matchMedia("(min-width: 901px)").addEventListener("change", (event) => { if (event.matches) setDrawer(false); });

  watchBottom();
  pager.reset();
  loadCounts();

  // Called when another tab opens: close the drawer without moving the keyboard focus
  return {
    closeDrawer: () => {
      if (!panel.classList.contains("is-open")) return;
      document.body.classList.remove("drawer-open");
      panel.classList.remove("is-open");
      $("pr-drawer-backdrop").hidden = true;
      $("pr-open-filters").setAttribute("aria-expanded", "false");
    },
  };
}
