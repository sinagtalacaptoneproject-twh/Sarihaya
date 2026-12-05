// ============================================================
// Seller application page (buyers only): identity verification to become an artist
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { getMyLatestApplication, submitApplication } from "../services/sellerApplicationService.js";
import {
  validateLegalName,
  validateContactNumber,
  validateAddress,
  validateDisabilityType,
  validatePwdIdNumber,
  validateProofFile,
  validateCommissionChoice,
  validateAbout,
  validateConsent,
} from "../utils/validators.js";
import { formatDateTime } from "../utils/formatters.js";
import { ROLES, ROUTES, DISABILITY_TYPES } from "../config/constants.js";

const form = document.getElementById("apply-form");
const status = document.getElementById("apply-status");
const errorMessage = document.getElementById("apply-error");
const formMessage = document.getElementById("form-message");
const submitButton = document.getElementById("submit-button");

// Every field: its input element and the element that shows its error.
const fields = {
  legalName: { input: document.getElementById("legal-name"), error: document.getElementById("legal-name-error") },
  contactNumber: { input: document.getElementById("contact-number"), error: document.getElementById("contact-number-error") },
  address: { input: document.getElementById("address"), error: document.getElementById("address-error") },
  disabilityType: { input: document.getElementById("disability-type"), error: document.getElementById("disability-type-error") },
  pwdIdNumber: { input: document.getElementById("pwd-id-number"), error: document.getElementById("pwd-id-number-error") },
  document: { input: document.getElementById("document"), error: document.getElementById("document-error") },
  commission: { input: document.getElementById("commission"), error: document.getElementById("commission-error") },
  about: { input: document.getElementById("about"), error: document.getElementById("about-error") },
  consent: { input: document.getElementById("consent"), error: document.getElementById("consent-error") },
};

function clearMessages() {
  formMessage.textContent = "";
  Object.values(fields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

function showFieldError(field, message) {
  field.error.textContent = message;
  if (message) field.input.setAttribute("aria-invalid", "true");
}

// Fill the disability type dropdown from the shared list.
function fillDisabilityOptions() {
  DISABILITY_TYPES.forEach((type) => {
    const option = document.createElement("option");
    option.value = type.value;
    option.textContent = type.label;
    fields.disabilityType.input.appendChild(option);
  });
}

// After a successful submit: show the "being reviewed" message instead of the form.
function showPending(submittedAt) {
  form.hidden = true;
  document.getElementById("rejected-section").hidden = true;
  document.getElementById("pending-text").textContent = "Submitted on " + formatDateTime(submittedAt) + ".";
  document.getElementById("pending-section").hidden = false;
}

async function handleSubmit(event) {
  event.preventDefault();
  clearMessages();

  const values = {
    legalName: fields.legalName.input.value.trim(),
    contactNumber: fields.contactNumber.input.value.trim(),
    address: fields.address.input.value.trim(),
    disabilityType: fields.disabilityType.input.value,
    pwdIdNumber: fields.pwdIdNumber.input.value.trim(),
    file: fields.document.input.files[0],
    commission: fields.commission.input.value,
    about: fields.about.input.value.trim(),
    consent: fields.consent.checked,
  };

  // 1. Validate every field before uploading anything
  const problems = {
    legalName: validateLegalName(values.legalName),
    contactNumber: validateContactNumber(values.contactNumber),
    address: validateAddress(values.address),
    disabilityType: validateDisabilityType(values.disabilityType),
    pwdIdNumber: validatePwdIdNumber(values.pwdIdNumber),
    document: validateProofFile(values.file),
    commission: validateCommissionChoice(values.commission),
    about: validateAbout(values.about),
    consent: validateConsent(values.consent),
  };

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });
  if (hasProblem) return;

  // 2. Upload the document and submit
  submitButton.disabled = true;
  submitButton.textContent = "Submitting...";

  const { error } = await submitApplication({
    legalName: values.legalName,
    contactNumber: values.contactNumber,
    address: values.address,
    disabilityType: values.disabilityType,
    pwdIdNumber: values.pwdIdNumber,
    openForCommission: values.commission === "yes",
    about: values.about,
    file: values.file,
  });

  if (error) {
    formMessage.textContent = error;
    submitButton.disabled = false;
    submitButton.textContent = "Submit Application";
    return;
  }

  form.reset();
  showPending(new Date().toISOString());
  window.scrollTo(0, 0);
}

async function init() {
  // Only buyers can apply. Artists and admins are sent to their own pages.
  const profile = await setupPage([ROLES.BUYER], ROUTES.profile);
  if (!profile) return;

  document.getElementById("back-link").href = ROUTES.profile;
  fillDisabilityOptions();

  const { application, error } = await getMyLatestApplication();
  status.textContent = "";

  if (error) {
    errorMessage.textContent = error;
    return;
  }

  if (application && application.status === "pending") {
    showPending(application.created_at);
    return;
  }

  if (application && application.status === "rejected") {
    document.getElementById("rejected-note").textContent = application.review_note || "No reason was given.";
    document.getElementById("rejected-section").hidden = false;
  }

  // First application, or re-applying after a rejection
  form.hidden = false;
  form.addEventListener("submit", handleSubmit);
}

init();
