// ============================================================
// Remembers the logged-in user's profile for the current browser tab (sessionStorage).
//
// Why: every page used to wait for two trips to Supabase (verify the login + load the profile)
// before it could draw the header and show the page, so each click showed a blank white screen.
// With this, the next page can draw its header and content straight away from the remembered
// profile, while the real checks run in the background (see pageSetup.js).
//
// It is only a speed-up, never the source of truth:
//   - it is used only when the saved login in this browser belongs to the same user
//   - the real checks (requireRole / getOptionalProfile) still run on every page, and they
//     redirect exactly as before if the remembered profile turns out to be out of date
//   - it is cleared on log out (authService.js) and lives only as long as the tab
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";

const KEY = "sarihaya-profile-cache";
const MAX_AGE_MS = 30 * 60 * 1000; // forget it after 30 minutes, even in a long-open tab

export function saveCachedProfile(profile) {
    if (!profile || !profile.id) return;
    try {
        sessionStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), profile }));
    } catch (error) { /* storage blocked or full: pages just load the normal (slower) way */ }
}

export function clearCachedProfile() {
    try { sessionStorage.removeItem(KEY); } catch (error) { /* ignore */ }
}

// The remembered profile, or null when there is none or it is not for the current login.
// supabase.auth.getSession() reads the saved login from this browser (no network in the normal case).
export async function getCachedProfile() {
    let entry = null;
    try {
        entry = JSON.parse(sessionStorage.getItem(KEY) || "null");
    } catch (error) {
        return null;
    }
    if (!entry || !entry.profile || Date.now() - entry.savedAt > MAX_AGE_MS) return null;

    const { data } = await supabase.auth.getSession();
    const session = data && data.session;
    if (!session || session.user.id !== entry.profile.id) {
        clearCachedProfile(); // logged out, or a different account in this tab
        return null;
    }
    return entry.profile;
}