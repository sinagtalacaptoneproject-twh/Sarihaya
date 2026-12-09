// ============================================================
// Admin: review seller applications (approve or reject)
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import {
  getApplications,
  getDocumentUrl,
  approveApplication,
  rejectApplication,
} from "../services/sellerApplicationService.js";
import { formatDateTime } from "../utils/formatters.js";
import { validateRejectionReason } from "../utils/validators.js";
import { ROLES, ROUTES, getDisabilityLabel } from "../config/constants.js";

const list = document.getElementById("application-list");
const status = document.getElementById("apps-status");
const errorMessage = document.getElementById("apps-error");
let pager = null;

// Add a "Label: value" line (textContent keeps applicant text safe from HTML injection).
function addLine(parent, label, value) {
  const line = document.createElement("p");
  line.textContent = label + ": " + (value || "-");
  parent.appendChild(line);
}

// Build one application card with its action buttons.
function createApplicationItem(app) {
  const item = document.createElement("li");
  item.className = "application";

  const title = document.createElement("h2");
  title.textContent = app.full_name;
  item.appendChild(title);

  addLine(item, "Status", app.status.toUpperCase());
  addLine(item, "Email", app.profiles ? app.profiles.email : "");
  addLine(item, "Submitted", formatDateTime(app.created_at));
  addLine(item, "Contact number", app.contact_number);
  addLine(item, "City and province", app.address);
  addLine(item, "Disability type", getDisabilityLabel(app.disability_type));
  addLine(item, "PWD ID number", app.pwd_id_number);
  addLine(item, "Open for commissions", app.open_for_commission ? "Yes" : "No");
  addLine(item, "Main art category", app.art_category);
  addLine(item, "Years creating art", app.years_active === null || app.years_active === undefined ? "" : String(app.years_active));
  addLine(item, "Portfolio link", app.portfolio_url);
  addLine(item, "About their art", app.about);

  // Proof document: a temporary link is created only when the admin asks for it
  const documentArea = document.createElement("p");
  const documentButton = document.createElement("button");
  documentButton.type = "button";
  documentButton.className = "btn btn-secondary";
  documentButton.textContent = "Load proof document";
  documentButton.setAttribute("aria-label", "Load proof document for " + app.full_name);
  documentButton.addEventListener("click", () => handleLoadDocument(app, documentButton, documentArea));
  documentArea.appendChild(documentButton);
  item.appendChild(documentArea);

  // Sample works (private files): temporary links, created only when the admin asks
  if (app.sample_paths && app.sample_paths.length > 0) {
    const sampleArea = document.createElement("p");
    const sampleButton = document.createElement("button");
    sampleButton.type = "button";
    sampleButton.className = "btn btn-secondary";
    sampleButton.textContent = "Load sample works (" + app.sample_paths.length + ")";
    sampleButton.addEventListener("click", async () => {
      sampleButton.disabled = true;
      sampleArea.querySelectorAll("a").forEach((old) => old.remove());
      for (let i = 0; i < app.sample_paths.length; i++) {
        const { url } = await getDocumentUrl(app.sample_paths[i]);
        if (!url) continue;
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = " Sample " + (i + 1) + " (opens for 2 minutes)";
        sampleArea.appendChild(link);
      }
      sampleButton.disabled = false;
    });
    sampleArea.appendChild(sampleButton);
    item.appendChild(sampleArea);
  }

  if (app.status === "pending") {
    const approveButton = document.createElement("button");
    approveButton.type = "button";
    approveButton.className = "btn btn-primary";
    approveButton.textContent = "Approve";
    approveButton.setAttribute("aria-label", "Approve application of " + app.full_name);
    approveButton.addEventListener("click", () => handleApprove(app, approveButton));
    item.appendChild(approveButton);

    const rejectButton = document.createElement("button");
    rejectButton.type = "button";
    rejectButton.className = "btn btn-secondary";
    rejectButton.textContent = "Reject";
    rejectButton.setAttribute("aria-label", "Reject application of " + app.full_name);
    rejectButton.addEventListener("click", () => handleReject(app, rejectButton));
    item.appendChild(rejectButton);
  } else {
    addLine(item, "Reviewed", formatDateTime(app.reviewed_at));
    if (app.review_note) addLine(item, "Reason given", app.review_note);
  }

  return item;
}

async function fetchPage({ from, limit }) {
  const result = await getApplications({ from, limit });
  return { items: result.applications, hasMore: result.hasMore, error: result.error };
}

// Create a temporary link to the private document and show it next to the button.
async function handleLoadDocument(app, button, area) {
  button.disabled = true;
  const { url, error } = await getDocumentUrl(app.document_path);
  button.disabled = false;

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  errorMessage.textContent = "";

  const old = area.querySelector("a");
  if (old) old.remove();

  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = " Open document (link works for 2 minutes)";
  area.appendChild(link);
}

async function handleApprove(app, button) {
  if (!window.confirm("Approve " + app.full_name + " as a seller? They will be able to upload and sell artworks.")) return;

  button.disabled = true;
  const { error } = await approveApplication(app.id);

  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  await pager.reset();
}

async function handleReject(app, button) {
  const reason = window.prompt("Reason for rejecting " + app.full_name + " (this is shown to the applicant):");
  if (reason === null) return; // cancelled

  const problem = validateRejectionReason(reason);
  if (problem) {
    errorMessage.textContent = problem;
    return;
  }

  button.disabled = true;
  const { error } = await rejectApplication(app.id, reason.trim());

  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  await pager.reset();
}

async function init() {
  // Only admins can open this page; everyone else goes to their own page
  const profile = await setupPage([ROLES.ADMIN], ROUTES.adminApplications);
  if (!profile) return;

  document.getElementById("back-link").href = ROUTES.adminDashboard;

  pager = createPager({
    listElement: list,
    statusElement: status,
    errorElement: errorMessage,
    moreButton: document.getElementById("more-button"),
    pageSize: 10,
    fetchPage,
    renderItem: createApplicationItem,
    emptyText: "No applications yet.",
    countText: (shown, hasMore) => "Showing " + shown + " application" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
  await pager.reset();
}

init();
