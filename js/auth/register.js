// ============================================================
// Registration page logic
// Every new account is a regular (buyer) account. Anyone who wants to sell applies later
// from their Profile page ("Become a Seller") and an administrator approves the application.
// ============================================================
import "../components/passwordToggle.js";
import "../utils/preferences.js"; // applies the saved text size
import "../utils/branding.js";    // puts the site name on the page
import { registerUser, loginWithGoogle, getSession } from "./authService.js";
import {
  validateFullName,
  validateEmail,
  validatePassword,
  validatePasswordMatch,
  validatePolicyAgreement,
} from "../utils/validators.js";
import { ROUTES } from "../config/constants.js";
import { renderSiteHeader } from "../components/siteHeader.js";
import { getMyProfile } from "../services/profileService.js";

const form = document.getElementById("register-form");
const submitButton = document.getElementById("register-button");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");

// Every text field: its input element and the element that shows its error.
const agreeInput = document.getElementById("agree");
const agreeError = document.getElementById("agree-error");

const fields = {
  fullName: { input: document.getElementById("full-name"), error: document.getElementById("full-name-error") },
  email: { input: document.getElementById("email"), error: document.getElementById("email-error") },
  password: { input: document.getElementById("password"), error: document.getElementById("password-error") },
  confirmPassword: { input: document.getElementById("confirm-password"), error: document.getElementById("confirm-password-error") },
};

// Clear all messages and invalid markers.
function clearMessages() {
  formMessage.textContent = "";
  formSuccess.textContent = "";
  agreeError.textContent = "";
  agreeInput.removeAttribute("aria-invalid");
  Object.values(fields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

// Show an error under one field and mark it invalid for screen readers.
function showFieldError(field, message) {
  field.error.textContent = message;
  if (message) field.input.setAttribute("aria-invalid", "true");
}

function resetButton() {
  submitButton.disabled = false;
  submitButton.textContent = "Register";
}

// Handle the form submission.
async function handleRegister(event) {
  event.preventDefault();
  clearMessages();

  const values = {
    fullName: fields.fullName.input.value.trim(),
    email: fields.email.input.value.trim(),
    password: fields.password.input.value,
    confirmPassword: fields.confirmPassword.input.value,
  };

  // 1. Validate every field before contacting Supabase
  const problems = {
    fullName: validateFullName(values.fullName),
    email: validateEmail(values.email),
    password: validatePassword(values.password, values.fullName),
    confirmPassword: validatePasswordMatch(values.password, values.confirmPassword),
  };

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });
  const agreeProblem = validatePolicyAgreement(agreeInput.checked);
  if (agreeProblem) {
    agreeError.textContent = agreeProblem;
    agreeInput.setAttribute("aria-invalid", "true");
    hasProblem = true;
  }
  if (hasProblem) return;

  // 2. Create the account (disable the button to prevent double submits)
  submitButton.disabled = true;
  submitButton.textContent = "Creating account...";

  const { needsConfirmation, error } = await registerUser({
    fullName: values.fullName,
    email: values.email,
    password: values.password,
  });

  if (error) {
    formMessage.textContent = error;
    resetButton();
    return;
  }

  // 3a. Email confirmation is required: tell the user to check their inbox
  if (needsConfirmation) {
    form.reset(); // also clears the agreement box
    formSuccess.textContent =
      "Account created! We sent a confirmation link to your email. Confirm it, then log in.";
    resetButton();
    return;
  }

  // 3b. Logged in right away: show the splash, then go Home
  window.SarihayaSplash?.show("Setting up your account…");
  const profile = await getMyProfile();
  window.SarihayaSplash?.rearm(); // the next page shows the splash too
  window.location.replace(profile ? ROUTES.home : ROUTES.login);
}

// On page load: logged-in users do not need to register again.
async function init() {
  renderSiteHeader(null, undefined, { hideAccount: true });

  form.addEventListener("submit", handleRegister);
  document.getElementById("google-button").addEventListener("click", async () => {
    // Google sign-up also creates an account, so the policies must be accepted first
    clearMessages();
    const agreeProblem = validatePolicyAgreement(agreeInput.checked);
    if (agreeProblem) {
      agreeError.textContent = agreeProblem;
      agreeInput.setAttribute("aria-invalid", "true");
      return;
    }
    const { error } = await loginWithGoogle();
    if (error) formMessage.textContent = error;
  });

  const session = await getSession();
  if (session) {
    const profile = await getMyProfile();
    if (profile) {
      window.SarihayaSplash?.show("Welcome back…");
      window.SarihayaSplash?.rearm();
      window.location.replace(ROUTES.home);
    }
  }
}

init();