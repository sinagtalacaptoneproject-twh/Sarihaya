// ============================================================
// Reset password page: opened from the link in the reset email
// ============================================================
import "../components/passwordToggle.js";
import "../utils/preferences.js"; // applies the saved text size
import "../utils/branding.js";    // puts the site name on the page
import { getSession, updatePassword, logoutUser } from "./authService.js";
import { getMyProfile, clearMustChangePassword } from "../services/profileService.js";
import { needsPasswordChange } from "./authGuard.js";
import { clearCachedProfile } from "./profileCache.js";
import { validatePassword, validatePasswordMatch } from "../utils/validators.js";
import { ROUTES } from "../config/constants.js";

const checkingMessage = document.getElementById("checking-message");
const invalidLink = document.getElementById("invalid-link");
const form = document.getElementById("reset-form");
const passwordInput = document.getElementById("password");
const confirmInput = document.getElementById("confirm-password");
const passwordError = document.getElementById("password-error");
const confirmError = document.getElementById("confirm-password-error");
const formMessage = document.getElementById("form-message");
const submitButton = document.getElementById("reset-button");
let userFullName = "";
let forcedChange = false; // true when an admin / super admin must set a new password (must_change_password)

function clearMessages() {
  passwordError.textContent = "";
  confirmError.textContent = "";
  formMessage.textContent = "";
  passwordInput.removeAttribute("aria-invalid");
  confirmInput.removeAttribute("aria-invalid");
}

async function handleSubmit(event) {
  event.preventDefault();
  clearMessages();

  const password = passwordInput.value;
  const confirmPassword = confirmInput.value;

  // 1. Validate before contacting Supabase
  const passwordProblem = validatePassword(password, userFullName);
  const confirmProblem = validatePasswordMatch(password, confirmPassword);

  if (passwordProblem || confirmProblem) {
    passwordError.textContent = passwordProblem;
    confirmError.textContent = confirmProblem;
    if (passwordProblem) passwordInput.setAttribute("aria-invalid", "true");
    if (confirmProblem) confirmInput.setAttribute("aria-invalid", "true");
    return;
  }

  // 2. Save the new password
  submitButton.disabled = true;
  submitButton.textContent = "Updating...";

  const { error } = await updatePassword(password);

  if (error) {
    formMessage.textContent = error;
    submitButton.disabled = false;
    submitButton.textContent = "Update Password";
    return;
  }

  // 3a. Forced change (admin / super admin): clear the flag, forget the remembered profile, go to the dashboard
  if (forcedChange) {
    const { error: flagError } = await clearMustChangePassword();
    if (flagError) {
      formMessage.textContent = flagError;
      submitButton.disabled = false;
      submitButton.textContent = "Update Password";
      return;
    }
    clearCachedProfile(); // the remembered profile still says must_change_password = true
    window.location.replace(ROUTES.adminDashboard);
    return;
  }

  // 3b. Normal reset-link flow: sign out so the user logs in again with the new password
  await logoutUser();
  window.location.replace(ROUTES.login + "?reason=password-reset");
}

// On page load: the reset link gives the user a temporary session.
// No session means the link is invalid, already used, or expired.
async function init() {
  const session = await getSession(); // waits for Supabase to read the link in the URL

  checkingMessage.hidden = true;

  if (!session) {
    invalidLink.hidden = false;
    return;
  }

  // Is this an admin who was told to change their password? (the profile is read with their own login)
  const profile = await getMyProfile();
  forcedChange = needsPasswordChange(profile);

  userFullName = (session.user && session.user.user_metadata && session.user.user_metadata.full_name) || "";
  
  form.hidden = false;
  form.addEventListener("submit", handleSubmit);
}

init();