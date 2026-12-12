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

// ---------- Lists for the admin tables ----------
// The admin pages group everything by user, so they need every matching row (not one page at a time).
// Supabase returns a limited number of rows per request, so this keeps asking until there are no more.
async function fetchAll(table, columns, filter) {
    const rows = [];
    for (;;) {
        let query = supabase
            .from(table)
            .select(columns)
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(rows.length, rows.length + 999);
        if (filter) query = query.eq(filter.column, filter.value);

        const { data, error } = await query;
        if (error) {
            console.error("Could not load " + table + ":", error.message);
            return { rows: [], error: "Couldn’t load " + table + ". Try again in a few minutes." };
        }
        if (data.length === 0) return { rows, error: null };
        rows.push(...data);
    }
}

// Every account. "*" includes "suspended" once database/admin_tools.sql has been run.
export function getAllUsers() {
    return fetchAll("profiles", "*");
}

// A short list of accounts matching a search (email or name). Returns { users, error }.
export async function getUsers({ search = "", limit = 25 } = {}) {
    const text = search.trim().replace(/[%,()]/g, "");
    let query = supabase.from("profiles").select("*").limit(limit);
    if (text) query = query.or("email.ilike.%" + text + "%,full_name.ilike.%" + text + "%");
    const { data, error } = await query;
    if (error) {
        console.error("Could not search users:", error.message);
        return { users: [], error: "Couldn’t search accounts. Try again in a few minutes." };
    }
    return { users: data || [], error: null };
}

// Just enough of every artwork / review to count them per user.
export function getArtworkIndex() {
    return fetchAll("artworks", "artist_id, status, created_at");
}

export function getReviewIndex() {
    return fetchAll("reviews", "buyer_id, artist_id, rating, created_at");
}

// One artist's artworks, drafts included.
export function getArtworksByArtist(artistId) {
    return fetchAll(
        "artworks",
        "id, title, status, category, price, stock, created_at, artist_id, image_path, thumb_path, alt_text",
        { column: "artist_id", value: artistId }
    );
}

// Why an artist's artworks were unpublished or removed (newest first).
export function getModerationNotes(artistId) {
    return fetchAll("artwork_moderation", "artwork_id, artwork_title, action, reason, created_at",
        { column: "artist_id", value: artistId });
}

// The reviews one user wrote (column "buyer_id") or received (column "artist_id").
export function getReviewsByUser(column, userId) {
    return fetchAll(
        "reviews",
        "id, rating, title, body, artist_reply, created_at, " +
        "artwork:artwork_id(title), buyer:buyer_id(full_name, email), artist:artist_id(full_name, email)",
        { column, value: userId }
    );
}

// ---------- Manage Users ----------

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

// Unpublish: the artwork disappears from the shop and its artist cannot publish it again. Returns { error }.
export async function hideArtwork(artworkId, reason) {
    const { error } = await supabase.rpc("admin_hide_artwork", { artwork_id: artworkId, reason_text: reason });
    if (error) {
        console.error("Hide failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t unpublish this artwork. Has database/admin_tools.sql been run again?") };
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
export async function removeArtwork(artworkId, reason) {
    const { data: images } = await supabase
        .from("artwork_images")
        .select("path, thumb_path")
        .eq("artwork_id", artworkId);

    const { error } = await supabase.rpc("admin_remove_artwork", { artwork_id: artworkId, reason_text: reason });

    if (error && error.code === "23503") {
        return { error: "This artwork has been ordered, so it cannot be removed. Unpublish it instead." };
    }
    if (error) {
        console.error("Could not remove artwork:", error.message);
        return { error: friendlyDbError(error, "Couldn’t remove the artwork. Has database/admin_tools.sql been run again?") };
    }

    // Remove the picture files too (if this fails, the artwork is still removed)
    const paths = (images || []).flatMap((image) => [image.path, image.thumb_path]).filter(Boolean);
    if (paths.length > 0) await supabase.storage.from(ARTWORK_BUCKET).remove(paths);
    return { error: null };
}

// ---------- Manage Reviews ----------

// Remove a review that breaks the rules. Returns { error }.
export async function removeReview(reviewId) {
    const { data, error } = await supabase.from("reviews").delete().eq("id", reviewId).select("id");
    if (error || !data || data.length === 0) {
        console.error("Could not remove review:", error ? error.message : "no row deleted");
        return { error: "Couldn’t remove this review. Try again." };
    }
    return { error: null };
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
