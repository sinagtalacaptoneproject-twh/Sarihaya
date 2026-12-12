// ============================================================
// Admin: review seller applications (approve or reject)
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { el, createAvatar, createBadge, createMeta, createRecordHead, makeButton } from "../components/adminList.js";
import { confirmDialog, promptDialog } from "../components/adminDialog.js";
import {
  getApplications,
  getDocumentUrl,
  approveApplication,
  rejectApplication,
} from "../services/sellerApplicationService.js";
import { formatDateTime } from "../utils/formatters.js";
import { validateRejectionReason } from "../utils/validators.js";
import { ADMIN_ROLES, ROLES, ROUTES, getDisabilityLabel } from "../config/constants.js";

const list = document.getElementById("application-list");
const status = document.getElementById("apps-status");
const errorMessage = document.getElementById("apps-error");
let pager = null;

const STATUS_TONES = { pending: "warn", approved: "good", rejected: "bad" };
const STATUS_LABELS = { pending: "Pending", approved: "Approved", rejected: "Rejected" };

function linkTo(url, text) {
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = text;
  return link;
}

// "Verification files" box: private files get a temporary link only when the admin asks for it.
function createDocsBox(app) {
  const box = el("div", "docs-box");
  box.appendChild(el("h3", "", "Verification files"));

  // Proof document
  const proofRow = el("div", "docs-row");
  const proofLinks = el("span", "docs-links");
  const proofButton = makeButton("Load proof document", "btn-secondary btn-sm", "Load proof document for " + app.full_name, async () => {
    proofButton.disabled = true;
    const { url, error } = await getDocumentUrl(app.document_path);
    proofButton.disabled = false;
    if (error) {
      errorMessage.textContent = error;
      return;
    }
    errorMessage.textContent = "";
    proofLinks.replaceChildren(linkTo(url, "Open document (link works for 2 minutes)"));
  });
  proofRow.append(proofButton, proofLinks);
  box.appendChild(proofRow);

  // Sample works
  if (app.sample_paths && app.sample_paths.length > 0) {
    const sampleRow = el("div", "docs-row");
    const sampleLinks = el("span", "docs-links");
    const sampleButton = makeButton("Load sample works (" + app.sample_paths.length + ")", "btn-secondary btn-sm", "Load sample works for " + app.full_name, async () => {
      sampleButton.disabled = true;
      sampleLinks.replaceChildren();
      for (let i = 0; i < app.sample_paths.length; i++) {
        const { url } = await getDocumentUrl(app.sample_paths[i]);
        if (url) sampleLinks.appendChild(linkTo(url, "Sample " + (i + 1) + " (opens for 2 minutes)"));
      }
      sampleButton.disabled = false;
    });
    sampleRow.append(sampleButton, sampleLinks);
    box.appendChild(sampleRow);
  }
  return box;
}

// Build one application card with its action buttons.
function createApplicationItem(app) {
  const item = document.createElement("li");
  item.className = "application" + (app.status === "pending" ? " application--pending" : "");

  const email = app.profiles ? app.profiles.email : "";
  item.appendChild(createRecordHead({
    lead: createAvatar(app.full_name, { large: true, tone: app.status === "pending" ? "gold" : "" }),
    title: app.full_name,
    subtitle: email ? email + " · Submitted " + formatDateTime(app.created_at) : "Submitted " + formatDateTime(app.created_at),
    badges: [createBadge(STATUS_LABELS[app.status] || app.status, STATUS_TONES[app.status] || "")],
  }));

  const body = el("div", "record-body");
  body.appendChild(createMeta([
    ["Contact number", app.contact_number],
    ["City and province", app.address],
    ["Disability type", getDisabilityLabel(app.disability_type)],
    ["PWD ID number", app.pwd_id_number],
    ["Main art category", app.art_category],
    ["Years creating art", app.years_active === null || app.years_active === undefined ? "" : String(app.years_active)],
    ["Open for commissions", app.open_for_commission ? "Yes" : "No"],
    ["Portfolio link", app.portfolio_url],
    ["About their art", app.about, { wide: true }],
  ]));
  body.appendChild(createDocsBox(app));

  if (app.status !== "pending") {
    const note = el("div", "review-note");
    note.appendChild(el("strong", "", "Reviewed " + formatDateTime(app.reviewed_at)));
    if (app.review_note) note.appendChild(el("span", "", "Reason given: " + app.review_note));
    if (app.status === "approved") note.className = "docs-box";
    body.appendChild(note);
  }
  item.appendChild(body);

  if (app.status === "pending") {
    const actions = el("div", "record-actions");
    const approveButton = makeButton("Approve", "btn-primary", "Approve application of " + app.full_name, () => handleApprove(app, approveButton));
    const rejectButton = makeButton("Reject", "btn-danger-outline", "Reject application of " + app.full_name, () => handleReject(app, rejectButton));
    actions.append(approveButton, rejectButton);
    item.appendChild(actions);
  }
  return item;
}

async function fetchPage({ from, limit }) {
  const result = await getApplications({ from, limit });
  return { items: result.applications, hasMore: result.hasMore, error: result.error };
}

async function handleApprove(app, button) {
  const ok = await confirmDialog({
    title: "Approve " + app.full_name + "?",
    message: "They will become an artist and be able to upload and sell artworks.",
    confirmText: "Approve seller",
  });
  if (!ok) return;

  button.disabled = true;
  const { error } = await approveApplication(app.id);
  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  errorMessage.textContent = "";
  await pager.reset();
}

async function handleReject(app, button) {
  const reason = await promptDialog({
    title: "Reject " + app.full_name + "?",
    message: "Write a short reason. The applicant will see it.",
    label: "Reason for rejecting",
    confirmText: "Reject application",
    danger: true,
    validate: validateRejectionReason,
  });
  if (reason === null) return; // cancelled

  button.disabled = true;
  const { error } = await rejectApplication(app.id, reason.trim());
  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  errorMessage.textContent = "";
  await pager.reset();
}

async function init() {
  // Only admins can open this page; everyone else goes to their own page
  const profile = await setupPage(ADMIN_ROLES, ROUTES.adminApplications);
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