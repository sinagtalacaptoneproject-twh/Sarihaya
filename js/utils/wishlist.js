// ============================================================
// Favorites ("hearts") on artworks.
//
// Logged-in users: saved in the database (table "favorites", see database/favorites.sql and
//   js/services/favoriteService.js), so they follow the account to any device.
// Visitors: saved in this browser only (localStorage) until they log in. The first time a user logs in,
//   the hearts saved in this browser are moved into their account.
//
// isSaved / toggleSaved stay instant (they use a copy in memory, remembered per user in localStorage so
// the first paint of a page is right). The database is loaded in the background and a "wishlist-changed"
// event tells hearts on the page to repaint.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { getFavoriteIds, addFavorite, removeFavorite } from "../services/favoriteService.js";
import { showToast } from "../components/toast.js";

const GUEST_KEY = "sarihaya:wishlist"; // visitors (and hearts saved before favorites moved to the database)
const userKey = (userId) => GUEST_KEY + ":" + userId;

let userId = null; // set once we know a user is logged in
let ids = readLocal(GUEST_KEY);
let loading = true;
const changedWhileLoading = new Map(); // artwork id -> saved?, replayed after the database answer

function readLocal(key) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch (error) {
    return [];
  }
}

function writeLocal(key, list) {
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch (error) {
    // storage blocked or full: the heart still works until the page is closed
  }
}

function removeLocal(key) {
  try { window.localStorage.removeItem(key); } catch (error) { /* ignore */ }
}

function announce() {
  window.dispatchEvent(new Event("wishlist-changed"));
}

async function load() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const user = session && session.user;
    if (!user) return; // visitor: browser-only hearts

    userId = user.id;
    ids = readLocal(userKey(userId)); // instant first paint for this user

    // Hearts saved in this browser before logging in move into the account (once)
    const guestIds = readLocal(GUEST_KEY);
    if (guestIds.length > 0) {
      await Promise.all(guestIds.map((id) => addFavorite(userId, id)));
      removeLocal(GUEST_KEY);
    }

    const { ids: saved, error } = await getFavoriteIds();
    if (error) return; // keep what this browser remembers
    const next = new Set(saved);
    changedWhileLoading.forEach((isNowSaved, id) => (isNowSaved ? next.add(id) : next.delete(id)));
    ids = [...next];
    writeLocal(userKey(userId), ids);
  } catch (error) {
    console.error("Could not load favorites:", error);
  } finally {
    loading = false;
    changedWhileLoading.clear();
    announce();
  }
}

// Resolves when the saved favorites have been loaded (or when there are none to load).
export const wishlistReady = load();

export function isSaved(id) {
  return ids.includes(id);
}

export function savedCount() {
  return ids.length;
}

// Flip the heart. Returns true when the artwork is now saved. The database follows in the background;
// if it refuses, the heart goes back and the page is told.
export function toggleSaved(id) {
  const wasSaved = ids.includes(id);
  ids = wasSaved ? ids.filter((entry) => entry !== id) : [...ids, id];
  const nowSaved = !wasSaved;
  writeLocal(userId ? userKey(userId) : GUEST_KEY, ids);
  announce();

  if (loading) {
    changedWhileLoading.set(id, nowSaved);
    // loading finished means the change above was applied too, but the database write still has to happen
    wishlistReady.then(async () => {
      if (!userId) return;
      const { error } = nowSaved ? await addFavorite(userId, id) : await removeFavorite(userId, id);
      if (error) revert(id, wasSaved, error);
    });
  } else if (userId) {
    (nowSaved ? addFavorite(userId, id) : removeFavorite(userId, id)).then(({ error }) => {
      if (error) revert(id, wasSaved, error);
    });
  }
  return nowSaved;
}

function revert(id, wasSaved, message) {
  if (message) showToast(message);
  ids = wasSaved ? [...new Set([...ids, id])] : ids.filter((entry) => entry !== id);
  if (userId) writeLocal(userKey(userId), ids);
  announce();
}