// ============================================================
// Shopping cart. Each user can only see and change their own cart
// (Row Level Security in database/cart.sql).
// After every change a "cart-changed" event is sent so the navigation count updates.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";

const MAX_QUANTITY = 99;

// Tell other parts of the page (the nav bar) that the cart changed.
function notifyCartChanged() {
  window.dispatchEvent(new Event("cart-changed"));
}

// The logged-in user's cart items with current price, stock and availability.
// Returns { items, error }.
export async function getCart() {
  const { data, error } = await supabase
    .from("my_cart")
    .select("id, artwork_id, quantity, title, price, stock, image_path, alt_text, artist_id, artist_name, is_available, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Could not load cart:", error.message);
    return { items: [], error: "Could not load your cart. Please try again later." };
  }
  return { items: data, error: null };
}

// Number of different artworks in the cart (for the nav bar). Returns 0 if it cannot be loaded.
export async function getCartCount() {
  const { count, error } = await supabase
    .from("cart_items")
    .select("id", { count: "exact", head: true });

  if (error) {
    console.error("Could not count cart items:", error.message);
    return 0;
  }
  return count || 0;
}

// Add an artwork to the cart (adds to the quantity if it is already there).
// stock (optional) is used to give a friendly message before asking the database.
// Returns { error }.
export async function addToCart({ artworkId, quantity, stock }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  // Is it already in the cart? (RLS means this only looks at the user's own cart)
  const { data: existing, error: findError } = await supabase
    .from("cart_items")
    .select("id, quantity")
    .eq("artwork_id", artworkId)
    .maybeSingle();

  if (findError) {
    console.error("Could not check cart:", findError.message);
    return { error: "Could not add to your cart. Please try again." };
  }

  const inCart = existing ? existing.quantity : 0;
  const newQuantity = inCart + quantity;

  if (stock !== undefined && newQuantity > stock) {
    return {
      error: inCart > 0
        ? "You already have " + inCart + " in your cart. Only " + stock + " available."
        : "Only " + stock + " available.",
    };
  }
  if (newQuantity > MAX_QUANTITY) {
    return { error: "You can have at most " + MAX_QUANTITY + " of one artwork in your cart." };
  }

  let result;
  if (existing) {
    result = await supabase.from("cart_items").update({ quantity: newQuantity }).eq("id", existing.id).select("id");
  } else {
    result = await supabase
      .from("cart_items")
      .insert({ user_id: user.id, artwork_id: artworkId, quantity: newQuantity })
      .select("id");
  }

  if (result.error || !result.data || result.data.length === 0) {
    console.error("Could not add to cart:", result.error ? result.error.message : "no row saved");
    return { error: "Could not add this artwork. It may be out of stock, unavailable, or your own artwork." };
  }

  notifyCartChanged();
  return { error: null };
}

// Set the quantity of a cart item. Returns { error }.
export async function updateCartQuantity(itemId, quantity) {
  const { data, error } = await supabase
    .from("cart_items")
    .update({ quantity })
    .eq("id", itemId)
    .select("id");

  if (error || !data || data.length === 0) {
    console.error("Could not update quantity:", error ? error.message : "no row updated");
    return { error: "Could not update the quantity. There may not be enough stock." };
  }
  notifyCartChanged();
  return { error: null };
}

// Remove an item from the cart. Returns { error }.
export async function removeCartItem(itemId) {
  const { error } = await supabase.from("cart_items").delete().eq("id", itemId);

  if (error) {
    console.error("Could not remove item:", error.message);
    return { error: "Could not remove the item. Please try again." };
  }
  notifyCartChanged();
  return { error: null };
}
