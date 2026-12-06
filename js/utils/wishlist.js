// ============================================================
// Saved artworks ("hearts") for the Discover page.
// Kept in this browser only (localStorage), so no login is needed. Fails quietly if storage is blocked.
// ============================================================
const KEY = "sarihaya:wishlist";

function read() {
  try {
    const value = JSON.parse(window.localStorage.getItem(KEY) || "[]");
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch (error) {
    return [];
  }
}

function write(ids) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(ids));
  } catch (error) {
    // storage blocked or full: the heart still works until the page is closed
  }
}

export function isSaved(id) {
  return read().includes(id);
}

export function savedCount() {
  return read().length;
}

// Flip the heart. Returns true when the artwork is now saved.
export function toggleSaved(id) {
  const ids = read();
  const index = ids.indexOf(id);
  if (index >= 0) ids.splice(index, 1);
  else ids.push(id);
  write(ids);
  window.dispatchEvent(new Event("wishlist-changed"));
  return index < 0;
}
