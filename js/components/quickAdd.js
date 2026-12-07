// ============================================================
// "Add to cart" button on artwork cards. Visitors are sent to log in (and come back afterwards),
// admins cannot buy, everyone else gets the artwork added with a short confirmation.
// ============================================================
import { addToCart } from "../services/cartService.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { showToast } from "./toast.js";
import { ROLES, ROUTES } from "../config/constants.js";

// profile: the logged-in profile, or null for a visitor. Returns a function: (artwork, button) => Promise.
export function createQuickAdd(profile) {
  return async function quickAdd(artwork, button) {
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
  };
}
