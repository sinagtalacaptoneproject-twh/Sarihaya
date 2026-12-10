// ============================================================
// Newsletter signup (the footer box). Emails are saved by a database function
// (database/newsletter.sql) that checks the address again.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { friendlyDbError } from "../utils/errors.js";

// Returns { error }.
export async function subscribeToNewsletter(email) {
    const { error } = await supabase.rpc("subscribe_to_newsletter", { p_email: email });

    if (error) {
        console.error("Could not subscribe:", error.message);
        return { error: friendlyDbError(error, "We couldn’t sign you up right now. Try again in a few minutes.") };
    }
    return { error: null };
}