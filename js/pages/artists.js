// ============================================================
// Artists page (PUBLIC): artists who have published artworks.
// The database searches and pages the list, so only one small batch loads at a time.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { renderSiteFooter } from "../components/footer.js";
import { createArtistCard } from "../components/artistCard.js";
import { createPager } from "../components/pager.js";
import { getArtists } from "../services/artworkService.js";
import { ROUTES, PAGE_SIZE } from "../config/constants.js";

const searchInput = document.getElementById("artist-search");
const commissionInput = document.getElementById("commission-only");
const SEARCH_DELAY_MS = 350;

let pager = null;
let searchTimer = null;

async function fetchPage({ from, limit, signal }) {
  const result = await getArtists({
    search: searchInput.value,
    commissionOnly: commissionInput.checked,
    from,
    limit,
    signal,
  });
  return { items: result.artists, hasMore: result.hasMore, error: result.error, aborted: result.aborted };
}

async function init() {
  const profile = await setupPublicPage(ROUTES.artists);
  renderSiteFooter();

  pager = createPager({
    listElement: document.getElementById("artist-list"),
    statusElement: document.getElementById("artists-status"),
    errorElement: document.getElementById("artists-error"),
    moreButton: document.getElementById("more-button"),
    pageSize: PAGE_SIZE.artists,
    fetchPage,
    renderItem: createArtistCard,
    emptyText: "No artists match your search.",
    countText: (shown, hasMore) => "Showing " + shown + " artist" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });

  searchInput.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => pager.reset(), SEARCH_DELAY_MS);
  });
  commissionInput.addEventListener("change", () => pager.reset());
  document.getElementById("artist-filters").addEventListener("submit", (event) => event.preventDefault());

  pager.reset();
}

init();
