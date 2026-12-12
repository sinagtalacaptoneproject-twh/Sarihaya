// ============================================================
// Forgot password page: sends the reset email
// ============================================================
import "../utils/preferences.js"; // applies the saved text size
import "../utils/branding.js";    // puts the site name on the page
import { requestPasswordReset } from "./authService.js";
import { validateEmail } from "../utils/validators.js";
import { renderSiteHeader, renderSiteFooter } from "../components/siteHeader.js";

// Same header as the Log in page (no account icon), plus the site footer
renderSiteHeader(null, undefined, { hideAccount: true });
renderSiteFooter();

const form = document.getElementById("forgot-form");
const emailInput = document.getElementById("email");
const emailError = document.getElementById("email-error");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");
const submitButton = document.getElementById("forgot-button");

function clearMessages() {
  emailError.textContent = "";
  formMessage.textContent = "";
  formSuccess.textContent = "";
  emailInput.removeAttribute("aria-invalid");
}

async function handleSubmit(event) {
  event.preventDefault();
  clearMessages();

  const email = emailInput.value.trim();

  // 1. Validate before contacting Supabase
  const problem = validateEmail(email);
  if (problem) {
    emailError.textContent = problem;
    emailInput.setAttribute("aria-invalid", "true");
    return;
  }

  // 2. Ask Supabase to send the email
  submitButton.disabled = true;
  submitButton.textContent = "Sending...";

  const { error } = await requestPasswordReset(email);

  submitButton.disabled = false;
  submitButton.textContent = "Send Reset Link";

  if (error) {
    formMessage.textContent = error;
    return;
  }

  // Same message whether or not the email exists (protects users' privacy)
  formSuccess.textContent =
    "If this email is registered, a password reset link has been sent. Check your inbox (and spam folder).";
  form.reset();
}

form.addEventListener("submit", handleSubmit);
