// ============================================================
// Admin-only data and actions: dashboard totals, Manage Users, Manage Artworks, Manage Reviews.
// Row Level Security lets only admins read every row; for anyone else these counts would be wrong,
// which is why every admin page checks the role first (see authGuard.js).
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { friendlyDbError } from "../utils/errors.js";

async function countRows(table, filter) {
    let query = supabase.from(table).select("*", { count: "exact", head: true });
    if (filter) query = query.eq(filter.column, filter.value);
    const { count, error } = await query;
    if (error) {
        console.error("Could not count " + table + ":", error.message);
        return null;
    }
    return count || 0;
}

// Returns { users, artists, artworks, error }. A number that could not load is null.
export async function getPlatformTotals() {
    const [users, artists, artworks] = await Promise.all([
        countRows("profiles"),
        countRows("profiles", { column: "role", value: "artist" }),
        countRows("artworks"),
    ]);
    const failed = users === null || artists === null || artworks === null;
    return {
        users,
        artists,
        artworks,
        error: failed ? "Some totals could not be loaded." : null,
    };
}

// ---------- Helpers ----------
const ARTWORK_BUCKET = "artwork-images";

// Keeps only letters, numbers and a few safe symbols, so search text can never change the query.
function safeSearch(text) {
    return String(text || "").replace(/[^\p{L}\p{N}@._ -]/gu, "").trim();
}

// ---------- Manage Users ----------

// One page of users. options: { from, limit, search, role }. Returns { users, hasMore, error }.
export async function getUsers({ from = 0, limit = 12, search = "", role = "" } = {}) {
    let query = supabase
        .from("profiles")
        .select("*") // includes "suspended" once database/admin_tools.sql has been run
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + limit);

    if (role) query = query.eq("role", role);
    const text = safeSearch(search);
    if (text) query = query.or("email.ilike.%" + text + "%,full_name.ilike.%" + text + "%");

    const { data, error } = await query;
    if (error) {
        console.error("Could not load users:", error.message);
        return { users: [], hasMore: false, error: "Couldn’t load users. Try again in a few minutes." };
    }
    return { users: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// How many artworks an artist has (shown in the user's details). Returns a number, or null if unknown.
export async function getArtworkCountForArtist(artistId) {
    return await countRows("artworks", { column: "artist_id", value: artistId });
}

// Super admin only: make a customer an admin (role "admin"), or turn an admin back into a customer
// (role "buyer"). Returns { error }.
export async function setUserRole(userId, role) {
    const { error } = await supabase.rpc("super_admin_set_user_role", { target_id: userId, new_role: role });
    if (error) {
        console.error("Role change failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this role. Has database/super_admin.sql been run?") };
    }
    return { error: null };
}

// Suspend (true) or reactivate (false) an account. Returns { error }.
export async function setUserSuspended(userId, suspend) {
    const { error } = await supabase.rpc("admin_set_user_suspended", { target_id: userId, suspend });
    if (error) {
        console.error("Suspend failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this account. Has database/admin_tools.sql been run?") };
    }
    return { error: null };
}

// ---------- Super admin: admin accounts ----------
const ADMIN_ACCOUNT_COLUMNS = "id, email, full_name, role, suspended, suspended_at, must_change_password, created_at";

// Creates an admin through the create-admin-account Edge Function (it needs the service key, so it cannot run in the browser).
// payload: { email, full_name, notes }. Returns { data: { user_id, email, temp_password }, error }.
export async function createAdminAccount(payload) {
    const { data, error } = await supabase.functions.invoke("create-admin-account", { body: payload });
    if (error) {
        console.error("Create admin failed:", error.message);
        let message = "";
        try { message = (await error.context.json()).error; } catch (parseError) { /* not a JSON reply */ }
        return { data: null, error: message || "Couldn’t create the admin account. Is the create-admin-account function deployed?" };
    }
    if (!data || !data.user_id) return { data: null, error: "Couldn’t create the admin account. Try again." };
    return { data, error: null };
}

// Every super admin and admin account. Returns { admins, error }.
export async function listAdminAccounts() {
    const { data, error } = await supabase
        .from("profiles")
        .select(ADMIN_ACCOUNT_COLUMNS)
        .in("role", ["super_admin", "admin"])
        .order("role", { ascending: false }) // enum order: super_admin first
        .order("created_at", { ascending: true })
        .limit(200);
    if (error) {
        console.error("Could not load admin accounts:", error.message);
        return { admins: [], error: "Couldn’t load admin accounts. Has database/super_admin.sql been run?" };
    }
    return { admins: data, error: null };
}

// Customer -> admin ("admin") or admin -> customer ("buyer"). Super admins are never changed. Returns { error }.
export async function updateAdminRole(userId, newRole) {
    const { error } = await supabase.rpc("super_admin_update_admin_role", { target_user_id: userId, new_role: newRole });
    if (error) {
        console.error("Role change failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this role. Has database/super_admin.sql been run?") };
    }
    return { error: null };
}

// Suspend (true) or reactivate (false) an admin account. Returns { error }.
export async function toggleAdminSuspension(userId, suspend) {
    const { error } = await supabase.rpc("admin_set_user_suspended", { target_id: userId, suspend });
    if (error) {
        console.error("Suspend failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this account. Has database/super_admin.sql been run?") };
    }
    return { error: null };
}

// ---------- Manage Artworks ----------

// One page of ALL artworks (drafts too) with the artist's name.
// options: { from, limit, search, status }. Returns { artworks, hasMore, error }.
export async function getAllArtworks({ from = 0, limit = 12, search = "", status = "" } = {}) {
    let query = supabase
        .from("artworks")
        .select("id, title, status, category, price, stock, created_at, artist_id, image_path, thumb_path, alt_text, artist:artist_id(full_name, email)")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + limit);

    if (status) query = query.eq("status", status);
    const text = safeSearch(search);
    if (text) query = query.ilike("title", "%" + text + "%");

    const { data, error } = await query;
    if (error) {
        console.error("Could not load artworks:", error.message);
        return { artworks: [], hasMore: false, error: "Couldn’t load artworks. Try again in a few minutes." };
    }
    return { artworks: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// Unpublish: the artwork disappears from the shop and its artist cannot publish it again. Returns { error }.
export async function hideArtwork(artworkId) {
    const { error } = await supabase.rpc("admin_hide_artwork", { artwork_id: artworkId });
    if (error) {
        console.error("Hide failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t unpublish this artwork. Has database/admin_tools.sql been run?") };
    }
    return { error: null };
}

// Give a hidden artwork back to its artist as a draft. Returns { error }.
export async function restoreArtwork(artworkId) {
    const { error } = await supabase.rpc("admin_restore_artwork", { artwork_id: artworkId });
    if (error) {
        console.error("Restore failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t restore this artwork.") };
    }
    return { error: null };
}

// Remove an artwork and its picture files. Artworks that were ordered cannot be removed
// (they are part of someone's order history): unpublish them instead. Returns { error }.
export async function removeArtwork(artworkId) {
    const { data: images } = await supabase
        .from("artwork_images")
        .select("path, thumb_path")
        .eq("artwork_id", artworkId);

    const { data, error } = await supabase.from("artworks").delete().eq("id", artworkId).select("id");

    if (error && error.code === "23503") {
        return { error: "This artwork has been ordered, so it cannot be removed. Unpublish it instead." };
    }
    if (error || !data || data.length === 0) {
        console.error("Could not remove artwork:", error ? error.message : "no row deleted");
        return { error: "Couldn’t remove the artwork. Try again." };
    }

    // Remove the picture files too (if this fails, the artwork is still removed)
    const paths = (images || []).flatMap((image) => [image.path, image.thumb_path]).filter(Boolean);
    if (paths.length > 0) await supabase.storage.from(ARTWORK_BUCKET).remove(paths);
    return { error: null };
}

// ---------- Manage Reviews ----------

// One page of all reviews, newest first. options: { from, limit, rating }.
// Returns { reviews, hasMore, error }.
export async function getAllReviews({ from = 0, limit = 12, rating = "" } = {}) {
    let query = supabase
        .from("reviews")
        .select(
            "id, rating, title, body, artist_reply, created_at, " +
            "artwork:artwork_id(title), buyer:buyer_id(full_name, email), artist:artist_id(full_name, email)"
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + limit);

    if (rating) query = query.eq("rating", Number(rating));

    const { data, error } = await query;
    if (error) {
        console.error("Could not load reviews:", error.message);
        return {
            reviews: [],
            hasMore: false,
            error: "Couldn’t load reviews. Has database/admin_tools.sql been run?",
        };
    }
    return { reviews: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// Remove a review that breaks the rules. Returns { error }.
export async function removeReview(reviewId) {
    const { data, error } = await supabase.from("reviews").delete().eq("id", reviewId).select("id");
    if (error || !data || data.length === 0) {
        console.error("Could not remove review:", error ? error.message : "no row deleted");
        return { error: "Couldn’t remove this review. Try again." };
    }
    return { error: null };
}