// ============================================================
// "Show more" paging for long lists, so a page only ever loads one batch at a time.
//
//   const pager = createPager({ listElement, statusElement, moreButton, pageSize, fetchPage, renderItem, emptyText });
//   pager.reset();     // load the first batch again (for example after a filter changed)
//
// fetchPage({ from, limit, signal }) must return { items, hasMore, error, aborted }.
// If a newer request starts while an older one is still loading, the old one is cancelled and ignored,
// so slow answers can never overwrite fresh ones.
// ============================================================
export function createPager({ listElement, statusElement, moreButton, errorElement, pageSize, fetchPage, renderItem, emptyText, countText }) {
  let nextFrom = 0;
  let shown = 0;
  let requestNumber = 0;
  let controller = null;

  async function load(isReset) {
    if (controller) controller.abort(); // cancel the older request
    controller = new AbortController();
    const myRequest = ++requestNumber;

    if (errorElement) errorElement.textContent = "";

    if (isReset) {
      nextFrom = 0;
      shown = 0;
      listElement.replaceChildren();
      moreButton.hidden = true;
      statusElement.textContent = "Loading...";
    } else {
      moreButton.disabled = true;
      moreButton.textContent = "Loading...";
    }

    const result = await fetchPage({ from: nextFrom, limit: pageSize, signal: controller.signal });
    if (myRequest !== requestNumber || result.aborted) return; // a newer request took over

    moreButton.disabled = false;
    moreButton.textContent = "Show more";

    if (result.error) {
      statusElement.textContent = "";
      if (errorElement) errorElement.textContent = result.error;
      moreButton.hidden = !isReset; // let the person try again
      return;
    }

    // Add only the new items (one batch of changes to the page)
    const fragment = document.createDocumentFragment();
    result.items.forEach((item) => fragment.appendChild(renderItem(item)));
    listElement.appendChild(fragment);

    shown += result.items.length;
    nextFrom += result.items.length;
    moreButton.hidden = !result.hasMore;

    statusElement.textContent = shown === 0
      ? (typeof emptyText === "function" ? emptyText() : emptyText)
      : (countText ? countText(shown, result.hasMore) : "Showing " + shown + (result.hasMore ? " so far." : "."));
  }

  // Reload what is already on screen WITHOUT clearing the list first (for example after a button changed an order).
  // The old cards stay visible until the new ones arrive, so the page never flashes or jumps.
  async function refresh() {
    if (controller) controller.abort();
    controller = new AbortController();
    const myRequest = ++requestNumber;

    const limit = Math.max(shown, pageSize);
    const result = await fetchPage({ from: 0, limit, signal: controller.signal });
    if (myRequest !== requestNumber || result.aborted) return;

    if (result.error) {
      if (errorElement) errorElement.textContent = result.error;
      return;
    }

    const fragment = document.createDocumentFragment();
    result.items.forEach((item) => fragment.appendChild(renderItem(item)));
    listElement.replaceChildren(fragment);

    shown = result.items.length;
    nextFrom = shown;
    moreButton.hidden = !result.hasMore;
    statusElement.textContent = shown === 0
      ? (typeof emptyText === "function" ? emptyText() : emptyText)
      : (countText ? countText(shown, result.hasMore) : "Showing " + shown + (result.hasMore ? " so far." : "."));
  }

  moreButton.addEventListener("click", () => load(false));

  return {
    reset: () => load(true),
    refresh,
    loadMore: () => load(false),
    count: () => shown,
  };
}