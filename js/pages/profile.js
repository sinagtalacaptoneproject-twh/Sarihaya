// ============================================================
// Reads and updates profile data (including role) in the "profiles" table.
// Row Level Security (database/schema.sql) decides what each user may do:
//   - normal users can read ONLY their own row
//   - admins can read every row
//   - users can change ONLY their own full_name (never their role)
// ============================================================
import { supabase } from "./supabaseClient.js"; // <-- match what your other services import

// Returns the logged-in user's profile { id, email, full_name, role } or null.
export async function getMyProfile() {
  // getUser() asks Supabase to verify the login (more trustworthy than local storage)
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*") // includes "suspended" once database/admin_tools.sql has been run
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Could not load profile:", error.message);
    return null;
  }
  return data; // null if the profile row does not exist
}

// After a forced password change: clears the logged-in user's must_change_password flag.
// Uses the database function from database/super_admin.sql (users cannot update that column directly).
// Returns { error }.
export async function clearMustChangePassword() {
  const { error } = await supabase.rpc("clear_must_change_password");
  if (error) {
    console.error("Could not clear the password flag:", error.message);
    return { error: "Your password was changed, but we couldn’t finish the update. Please try again." };
  }
  return { error: null };
}

// Change the logged-in user's own display name. Returns { error }.
export async function updateMyName(fullName) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name: fullName })
    .eq("id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Could not update name:", error ? error.message : "no row updated");
    return { error: "Couldn’t update your name. Try again." };
  }
  return { error: null };
}

// Admin only: one page of profiles. For non-admins, RLS returns just their own row.
// options: { from, limit }. Returns { profiles, hasMore, error }.
export async function getAllProfiles({ from = 0, limit = 25 } = {}) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, created_at")
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + limit);

  if (error) {
    console.error("Could not load profiles:", error.message);
    return { profiles: [], hasMore: false, error: "Couldn’t load users. Try again in a few minutes." };
  }
  return { profiles: data.slice(0, limit), hasMore: data.length > limit, error: null };
}