// ============================================================
// My Favorites: every artwork the user hearted (saved in the database, see database/favorites.sql).
// Un-hearting a card removes it from this page. Add to cart works like on the Discover page.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createDiscoverCard } from "../components/discoverCard.js";
import { createQuickAdd } from "../components/quickAdd.js";
import { getFavoriteArtworks } from "../services/favoriteService.js";
import { ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);

async function init() {
    const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.favorites);
    if (!profile) return;

    $("fav-shop-link").href = ROUTES.shop;
    const list = $("fav-list");
    const status = $("fav-status");

    const { artworks, error } = await getFavoriteArtworks();
    status.hidden = true;
    if (error) {
        $("fav-error").textContent = error;
        return;
    }

    function showEmptyIfNeeded() {
        $("fav-empty").hidden = list.children.length > 0;
    }

    const renderCard = createDiscoverCard({
        onAddToCart: createQuickAdd(profile),
        // The heart on this page means "remove": take the card away once it is un-hearted
        onSavedChange: (artwork, saved) => {
            if (saved) return;
            const card = [...list.children].find((item) => item.querySelector('a[href$="id=' + encodeURIComponent(artwork.id) + '"]'));
            if (card) card.remove();
            showEmptyIfNeeded();
        },
    });
    list.replaceChildren(...artworks.map(renderCard));
    showEmptyIfNeeded();
}

init();