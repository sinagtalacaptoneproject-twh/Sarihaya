// ============================================================
// Login page logic
// ============================================================
import "../components/passwordToggle.js";
import "../utils/preferences.js"; // applies the saved text size
import "../utils/branding.js";    // puts the site name on the page
import { loginUser, loginWithGoogle, logoutUser, getSession } from "./authService.js";
import { validateEmail, validatePassword } from "../utils/validators.js";
import { getSafeNext } from "./authGuard.js";
import { ROUTES, getRoleHome } from "../config/constants.js";
import { getMyProfile } from "../services/profileService.js";
import { renderSiteHeader } from "../components/siteHeader.js";

const form = document.getElementById("login-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const emailError = document.getElementById("email-error");
const passwordError = document.getElementById("password-error");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");
const submitButton = document.getElementById("login-button");
const googleButton = document.getElementById("google-button");

const NO_PROFILE_MESSAGE =
  "Your account has no profile yet. Please contact the Sarihaya administrator.";

const SUSPENDED_MESSAGE =
  "This account has been suspended. Please contact the Sarihaya administrator.";

// Clear all messages and invalid markers.
function clearMessages() {
  emailError.textContent = "";
  passwordError.textContent = "";
  formMessage.textContent = "";
  formSuccess.textContent = "";
  emailInput.removeAttribute("aria-invalid");
  passwordInput.removeAttribute("aria-invalid");
}

// Show an error under one field and mark it invalid for screen readers.
function showFieldError(input, errorElement, message) {
  errorElement.textContent = message;
  if (message) input.setAttribute("aria-invalid", "true");
}

// Re-enable the submit button.
function resetButton() {
  submitButton.disabled = false;
  submitButton.textContent = "Log In";
}

// Where to go after logging in: back to the page that asked for a login (if any), otherwise the
// role's own start page (Home for customers, the Artist Dashboard for artists).
function getDestination(role) {
  const next = new URLSearchParams(window.location.search).get("next");
  return getSafeNext(next) || getRoleHome(role);
}

// Checks the user has a profile, then goes to the destination.
// Looks up the user's profile (from the secure profiles table) and goes to the
// matching page. If there is no profile, sign out and show a message.
// Returns true if a redirect started.
async function redirectByRole() {
  // Show the splash right away so there is no plain white screen while the next page loads
  window.SarihayaSplash?.show("Logging you in…");
  const profile = await getMyProfile();

  if (!profile) {
    window.SarihayaSplash?.hide();
    await logoutUser();
    formMessage.textContent = NO_PROFILE_MESSAGE;
    return false;
  }
  window.SarihayaSplash?.rearm(); 
  if (profile.suspended) {
    await logoutUser();
    formMessage.textContent = SUSPENDED_MESSAGE;
    return false;
  }
  window.location.replace(getDestination(profile.role));
  return true;
}

// Handle the form submission.
async function handleLogin(event) {
  event.preventDefault();
  clearMessages();

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  // 1. Validate input before sending anything to Supabase
  const emailProblem = validateEmail(email);
  const passwordProblem = validatePassword(password);

  if (emailProblem || passwordProblem) {
    showFieldError(emailInput, emailError, emailProblem);
    showFieldError(passwordInput, passwordError, passwordProblem);
    return;
  }

  // 2. Send to Supabase Auth (disable the button to prevent double submits)
  submitButton.disabled = true;
  submitButton.textContent = "Logging in...";

  const { error } = await loginUser(email, password);

  if (error) {
    formMessage.textContent = error;
    resetButton();
    return;
  }

  // 3. Redirect based on the user's role
  const redirected = await redirectByRole();
  if (!redirected) resetButton();
}

// "Continue with Google": sends the browser to Google, which returns here logged in.
async function handleGoogle() {
  clearMessages();
  googleButton.disabled = true;
  const { error } = await loginWithGoogle();
  if (error) {
    formMessage.textContent = error;
    googleButton.disabled = false;
  }
}

// On page load: if already logged in, go straight to the role's page.
// Otherwise show the login form.
async function init() {
  renderSiteHeader(null, undefined, { hideAccount: true });

  form.addEventListener("submit", handleLogin);
  googleButton.addEventListener("click", handleGoogle);

  // Messages passed from other pages through the URL
  const params = new URLSearchParams(window.location.search);
  const reason = params.get("reason");
  if (getSafeNext(params.get("next"))) {
    formSuccess.textContent = "Please log in to continue.";
  }
  if (reason === "no-profile") {
    formMessage.textContent = NO_PROFILE_MESSAGE;
  } else if (reason === "suspended") {
    formMessage.textContent = SUSPENDED_MESSAGE;
  } else if (reason === "password-reset") {
    formSuccess.textContent = "Your password was updated. Please log in with your new password.";
  }

  const session = await getSession();
  if (session) await redirectByRole();
}

init();