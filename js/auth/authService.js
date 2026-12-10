// ============================================================
// Authentication functions that talk to Supabase Auth
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { ROUTES } from "../config/constants.js";
import { clearCachedProfile } from "./profileCache.js";

// Log in with email and password.
// Returns { user, error } where error is a friendly message string or null.
export async function loginUser(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { user: null, error: getFriendlyError(error, "Login failed. Please try again.") };
  }
  return { user: data.user, error: null };
}

// Log in / sign up with Google. The browser leaves for Google, then comes back to the Log in page,
// which sees the new session and continues (see login.js). Needs the Google provider turned on in
// Supabase (Authentication > Providers > Google).
// Returns { error } with a friendly message or null.
export async function loginWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: new URL(ROUTES.login, window.location.origin).href },
  });
  if (error) {
    return { error: getFriendlyError(error, "Could not start Google sign-in. Please try again.") };
  }
  return { error: null };
}

// Register a new account. EVERY new account is a regular (buyer) account: nobody can sign up as a seller.
// To sell, the user applies from their Profile page and an administrator must approve
// (see sellerApplicationService.js).
// Returns { session, needsConfirmation, error }:
//   - session: set when the user is logged in right away (email confirmation OFF)
//   - needsConfirmation: true when the user must confirm their email first
export async function registerUser({ fullName, email, password }) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      // Where the confirmation email link sends the user (must be allowed in Supabase URL settings)
      emailRedirectTo: new URL(ROUTES.login, window.location.origin).href,
    },
  });

  if (error) {
    return {
      session: null,
      needsConfirmation: false,
      error: getFriendlyError(error, "Registration failed. Please try again."),
    };
  }

  // When the email is already registered, Supabase hides it and returns a user with no identities.
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return {
      session: null,
      needsConfirmation: false,
      error: "This email is already registered. Please log in instead.",
    };
  }

  return { session: data.session, needsConfirmation: !data.session, error: null };
}

// Send a password reset email.
// The link in the email opens the reset-password page (must be allowed in Supabase URL settings).
// Returns { error }. Errors that would reveal whether an email exists are NOT returned,
// so the page can always show the same "if this email is registered..." message.
export async function requestPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: new URL(ROUTES.resetPassword, window.location.origin).href,
  });

  if (error) {
    // null means "not a problem we should show" (keeps account existence private)
    return { error: getFriendlyError(error, null) };
  }
  return { error: null };
}

// Set a new password for the user who opened the reset link (or is logged in).
// Returns { error } with a friendly message or null.
export async function updatePassword(newPassword) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });

  if (error) {
    return { error: getFriendlyError(error, "Could not update your password. Please try again.") };
  }
  return { error: null };
}

// Log out the current user (clears the saved session).
export async function logoutUser() {
  clearCachedProfile(); // the remembered profile must not outlive the login
  const { error } = await supabase.auth.signOut();
  return { error: error ? error.message : null };
}

// Get the current session (null if not logged in).
export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

// Convert Supabase error messages into user-friendly text.
// Returns the fallback when the message is not recognised.
function getFriendlyError(error, fallback) {
  const message = (error.message || "").toLowerCase();

  if (message.includes("invalid login credentials")) {
    return "Incorrect email or password.";
  }
  if (message.includes("email not confirmed")) {
    return "Please confirm your email address before logging in.";
  }
  if (message.includes("already registered")) {
    return "This email is already registered. Please log in instead.";
  }
  if (message.includes("different from the old password")) {
    return "Your new password must be different from your old password.";
  }
  if (message.includes("password should be")) {
    return "Password is too weak. Use at least 6 characters.";
  }
  if (message.includes("rate limit") || message.includes("too many") || message.includes("security purposes")) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (message.includes("error sending")) {
    return "We could not send the email right now. Please try again later.";
  }
  if (message.includes("signups not allowed") || message.includes("signup is disabled")) {
    return "Registration is currently disabled.";
  }
  if (message.includes("failed to fetch") || message.includes("network")) {
    return "Network error. Please check your internet connection.";
  }
  return fallback;
}