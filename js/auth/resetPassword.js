// ============================================================
// Reset password page: opened from the link in the reset email
// ============================================================
import "../components/passwordToggle.js";
import "../utils/preferences.js"; // applies the saved text size
import "../utils/branding.js";    // puts the site name on the page
import { getSession, updatePassword, logoutUser } from "./authService.js";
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

  // 3. Sign out so the user logs in again with the new password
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

  userFullName = (session.user && session.user.user_metadata && session.user.user_metadata.full_name) || "";
  
  form.hidden = false;
  form.addEventListener("submit", handleSubmit);
}

init();
