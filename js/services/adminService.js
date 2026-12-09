// ============================================================
// Admin-only numbers for the dashboard (platform totals).
// Row Level Security lets only admins read every row; for anyone else these counts would be wrong,
// which is why every admin page checks the role first (see authGuard.js).
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";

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