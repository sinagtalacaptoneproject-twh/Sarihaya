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

// The pictures a buyer chooses from: everything after the cover, only when there are two or more.
export function getOptionImages(images) {
  return images.length > 2 ? images.slice(1) : [];
}

// Adds the chosen option (name and picture) to the cart rows, and how many of the same artwork
// are on other rows (they share one stock). Rows without an option are left as they are.
async function addOptionDetails(rows) {
  if (rows.length === 0) return rows;
  const { data: lines, error } = await supabase.from("cart_items").select("id, image_id");
  if (error) return rows; // database/variants.sql has not been run yet

  const ids = (lines || []).map((line) => line.image_id).filter(Boolean);
  let images = [];
  if (ids.length > 0) {
    const result = await supabase.from("public_artwork_images").select("id, path, thumb_path, alt_text").in("id", ids);
    images = result.data || [];
  }
  return rows.map((row) => {
    const line = (lines || []).find((entry) => entry.id === row.id);
    const image = line && images.find((entry) => entry.id === line.image_id);
    const otherQuantity = rows
      .filter((other) => other.id !== row.id && other.artwork_id === row.artwork_id)
      .reduce((sum, other) => sum + other.quantity, 0);
    const item = { ...row, other_quantity: otherQuantity };
    if (image) {
      item.title = row.title + " (" + image.alt_text + ")";
      item.image_path = image.path;
      item.thumb_path = image.thumb_path;
    }
    return item;
  });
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
    return { items: [], error: "Couldn’t load your cart. Try again in a few minutes." };
  }
  return { items: await addOptionDetails(data), error: null };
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

// Add an artwork to the cart (adds to the quantity if the same option is already there).
// stock (optional) is used to give a friendly message before asking the database.
// imageId is the chosen option, for artworks that have options.
// Returns { error, needsOption }.
export async function addToCart({ artworkId, quantity, stock, imageId = null }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const gallery = await supabase
    .from("public_artwork_images")
    .select("id")
    .eq("artwork_id", artworkId)
    .order("position", { ascending: true });
  if (gallery.error) return { error: "Couldn’t add to your cart. Try again." };
  if (!imageId && getOptionImages(gallery.data || []).length > 0) {
    return { error: "Choose an option first.", needsOption: true };
  }

  // Is it already in the cart? (RLS means this only looks at the user's own cart)
  const { data: rows, error: findError } = await supabase
    .from("cart_items")
    .select(imageId ? "id, quantity, image_id" : "id, quantity")
    .eq("artwork_id", artworkId);

  if (findError) {
    console.error("Could not check cart:", findError.message);
    return { error: "Couldn’t add to your cart. Try again." };
  }

  const lines = rows || [];
  const existing = imageId ? lines.find((line) => line.image_id === imageId) : lines[0];
  const inCart = lines.reduce((sum, line) => sum + line.quantity, 0); // all options share the stock
  const newQuantity = (existing ? existing.quantity : 0) + quantity;

  if (stock !== undefined && inCart + quantity > stock) {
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
      .insert({ user_id: user.id, artwork_id: artworkId, quantity: newQuantity, ...(imageId && { image_id: imageId }) })
      .select("id");
  }

  if (result.error || !result.data || result.data.length === 0) {
    console.error("Could not add to cart:", result.error ? result.error.message : "no row saved");
    return { error: "Couldn’t add this artwork. It may be out of stock, unavailable, or your own artwork." };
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
    return { error: "Couldn’t update the quantity. There may not be enough stock." };
  }
  notifyCartChanged();
  return { error: null };
}

// Remove an item from the cart. Returns { error }.
export async function removeCartItem(itemId) {
  const { error } = await supabase.from("cart_items").delete().eq("id", itemId);

  if (error) {
    console.error("Could not remove item:", error.message);
    return { error: "Couldn’t remove the item. Try again." };
  }
  notifyCartChanged();
  return { error: null };
}
