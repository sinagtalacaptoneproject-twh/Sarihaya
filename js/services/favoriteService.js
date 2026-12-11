// ============================================================
// Favorites (the heart on every artwork). Each user can only see and change their own
// favorites (Row Level Security in database/favorites.sql).
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";

// Same columns the artwork cards use
const CARD_COLUMNS =
    "id, title, price, stock, category, image_path, thumb_path, alt_text, artist_id, artist_name, rating_avg, rating_count, sold_count, created_at";

// Turns a database error into a message that says what to do. A missing table means
// database/favorites.sql has not been run in the Supabase SQL Editor yet.
function describeError(error, fallback) {
    const missingTable = error.code === "42P01" || error.code === "PGRST205" || /favorites/.test(error.message || "") && /does not exist|schema cache/.test(error.message || "");
    if (missingTable) return "The favorites table is missing. Run database/favorites.sql in Supabase.";
    if (error.code === "42501") return "Not allowed to save this favorite (you cannot favorite your own artwork or one that is not published).";
    return fallback;
}

// The ids of everything the logged-in user hearted, newest first. Returns { ids, error }.
export async function getFavoriteIds() {
    const { data, error } = await supabase
        .from("favorites")
        .select("artwork_id")
        .order("created_at", { ascending: false });
    if (error) {
        console.error("Could not load favorites:", error.code, error.message);
        return { ids: [], error: describeError(error, "Couldn’t load your favorites. Try again in a few minutes.") };
    }
    return { ids: data.map((row) => row.artwork_id), error: null };
}

// Heart an artwork. Hearting it twice is fine. Returns { error }.
export async function addFavorite(userId, artworkId) {
    const { error } = await supabase.from("favorites").insert({ user_id: userId, artwork_id: artworkId });
    // 23505 = already hearted: that is fine
    if (error && error.code !== "23505") {
        console.error("Could not save favorite:", error.code, error.message);
        return { error: describeError(error, "Couldn’t save this favorite. Try again.") };
    }
    return { error: null };
}

// Un-heart an artwork. Returns { error }.
export async function removeFavorite(userId, artworkId) {
    const { error } = await supabase
        .from("favorites")
        .delete()
        .eq("user_id", userId)
        .eq("artwork_id", artworkId);
    if (error) {
        console.error("Could not remove favorite:", error.code, error.message);
        return { error: describeError(error, "Couldn’t remove this favorite. Try again.") };
    }
    return { error: null };
}

// The favorited artworks that are still published, newest favorite first. Returns { artworks, error }.
export async function getFavoriteArtworks() {
    const { ids, error } = await getFavoriteIds();
    if (error) return { artworks: [], error };
    if (ids.length === 0) return { artworks: [], error: null };

    const { data, error: artworkError } = await supabase
        .from("public_artworks")
        .select(CARD_COLUMNS)
        .in("id", ids);
    if (artworkError) {
        console.error("Could not load favorite artworks:", artworkError.message);
        return { artworks: [], error: "Couldn’t load your favorites. Try again in a few minutes." };
    }
    const order = new Map(ids.map((id, index) => [id, index]));
    data.sort((a, b) => order.get(a.id) - order.get(b.id));
    return { artworks: data, error: null };
}