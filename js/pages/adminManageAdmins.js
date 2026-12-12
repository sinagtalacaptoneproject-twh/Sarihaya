// ============================================================
// Super Admin: Manage Admins (create admins, promote customers, demote, suspend or reactivate).
// Super admin accounts get no action buttons: they can never be suspended, demoted or deleted
// (the database enforces this too, see database/super_admin.sql).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { el, createAvatar, createBadge, makeButton } from "../components/adminList.js";
import { confirmDialog } from "../components/adminDialog.js";
import {
    createAdminAccount, listAdminAccounts, updateAdminRole, toggleAdminSuspension, getUsers,
} from "../services/adminService.js";
import { formatDateTime } from "../utils/formatters.js";
import { ROLES, ROLE_LABELS, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const list = $("admin-list");
const listStatus = $("list-status");
const pageError = $("page-error");
const pageSuccess = $("page-success");
const createDialog = $("create-dialog");
const createForm = $("create-form");
const credentialsDialog = $("credentials-dialog");
const promoteForm = $("promote-form");
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function showMessage(error, success = "") {
    pageError.textContent = error;
    pageSuccess.textContent = success;
}

// ---------- Table ----------
function createRow(account) {
    const row = document.createElement("tr");
    const name = (account.full_name || "").trim() || account.email || "Unnamed";

    const nameCell = document.createElement("td");
    const wrap = el("div", "user-cell");
    wrap.appendChild(createAvatar(name));
    wrap.appendChild(el("div", "user-cell-text")).appendChild(el("span", "user-cell-name", name));
    nameCell.appendChild(wrap);

    const emailCell = el("td", "", account.email || "-");

    const roleCell = document.createElement("td");
    roleCell.appendChild(createBadge(ROLE_LABELS[account.role] || account.role, account.role === ROLES.SUPER_ADMIN ? "dark" : ""));

    const statusCell = document.createElement("td");
    statusCell.appendChild(account.suspended
        ? createBadge("Suspended", "bad")
        : createBadge("Active", "good"));
    if (account.suspended && account.suspended_at) {
        statusCell.appendChild(el("span", "user-cell-sub", " since " + formatDateTime(account.suspended_at)));
    }

    const passwordCell = document.createElement("td");
    passwordCell.appendChild(account.must_change_password
        ? createBadge("Change required", "warn")
        : createBadge("Not required"));

    row.append(nameCell, emailCell, roleCell, statusCell, passwordCell, createActionsCell(account, name));
    return row;
}

function createActionsCell(account, name) {
    const cell = document.createElement("td");
    // Super admins: no controls at all
    if (account.role !== ROLES.ADMIN) {
        cell.appendChild(el("span", "user-cell-sub", "Protected"));
        return cell;
    }

    const actions = el("div", "row-actions");
    const suspend = !account.suspended;
    const suspendButton = makeButton(
        suspend ? "Suspend" : "Reactivate",
        suspend ? "btn-danger-outline" : "btn-primary",
        (suspend ? "Suspend " : "Reactivate ") + name,
        () => handleSuspend(account, suspend, name, suspendButton)
    );
    const demoteButton = makeButton(
        "Demote to customer", "btn-danger-outline", "Demote " + name + " to customer",
        () => handleDemote(account, name, demoteButton)
    );
    actions.append(suspendButton, demoteButton);
    cell.appendChild(actions);
    return cell;
}

async function loadAccounts() {
    listStatus.textContent = "Loading admin accounts...";
    const { admins, error } = await listAdminAccounts();
    list.replaceChildren();
    if (error) {
        listStatus.textContent = "";
        pageError.textContent = error;
        return;
    }
    admins.forEach((account) => list.appendChild(createRow(account)));
    listStatus.textContent = admins.length + " account" + (admins.length === 1 ? "" : "s") + ".";
}

// Runs a change, shows the result, reloads the table and keeps keyboard focus on the page.
async function runAction(button, action, successText) {
    button.disabled = true;
    const { error } = await action();
    if (error) {
        showMessage(error);
        button.disabled = false;
        return;
    }
    showMessage("", successText);
    await loadAccounts();
    $("admins-heading").focus();
}

async function handleSuspend(account, suspend, name, button) {
    const ok = await confirmDialog(suspend
        ? { title: "Suspend " + name + "?", message: "They will be signed out and cannot log in until you reactivate the account.", confirmText: "Suspend", danger: true }
        : { title: "Reactivate " + name + "?", message: "They will be able to log in again.", confirmText: "Reactivate" });
    if (!ok) return;
    await runAction(button, () => toggleAdminSuspension(account.id, suspend), name + (suspend ? " was suspended." : " was reactivated."));
}

async function handleDemote(account, name, button) {
    const ok = await confirmDialog({
        title: "Demote " + name + "?",
        message: "They will lose all admin access and become a customer again.",
        confirmText: "Demote to customer", danger: true,
    });
    if (!ok) return;
    await runAction(button, () => updateAdminRole(account.id, ROLES.BUYER), name + " is now a customer.");
}

// ---------- Create Admin ----------
function clearCreateErrors() {
    ["create-email-error", "create-name-error", "create-notes-error", "create-error"].forEach((id) => { $(id).textContent = ""; });
    createForm.querySelectorAll("[aria-invalid]").forEach((input) => input.removeAttribute("aria-invalid"));
}

function fail(inputId, errorId, text) {
    $(errorId).textContent = text;
    $(inputId).setAttribute("aria-invalid", "true");
    return false;
}

function validateCreate(values) {
    clearCreateErrors();
    let firstBad = null;
    const check = (ok, inputId) => { if (!ok && !firstBad) firstBad = inputId; };
    check(EMAIL_PATTERN.test(values.email) || fail("create-email", "create-email-error", "Enter a valid email address."), "create-email");
    check(values.full_name.length >= 2 || fail("create-name", "create-name-error", "Enter the full name (at least 2 characters)."), "create-name");
    check(values.notes.length <= 500 || fail("create-notes", "create-notes-error", "Notes must be 500 characters or fewer."), "create-notes");
    if (firstBad) $(firstBad).focus();
    return !firstBad;
}

async function handleCreate(event) {
    event.preventDefault();
    const values = {
        email: $("create-email").value.trim().toLowerCase(),
        full_name: $("create-name").value.trim(),
        notes: $("create-notes").value.trim(),
    };
    if (!validateCreate(values)) return;

    const submit = $("create-submit");
    submit.disabled = true;
    submit.textContent = "Creating...";
    const { data, error } = await createAdminAccount(values);
    submit.disabled = false;
    submit.textContent = "Create admin";

    if (error) {
        $("create-error").textContent = error;
        return;
    }
    createDialog.close();
    createForm.reset();
    showCredentials(data);
    showMessage("", "Admin account created for " + data.email + ".");
    loadAccounts();
}

// ---------- One-time credential handover ----------
let handover = null; // held in memory only while the card is open

function showCredentials({ email, temp_password: password }) {
    handover = { email, password };
    $("cred-email").textContent = email;
    $("cred-password").textContent = password;
    $("copy-status").textContent = "";
    credentialsDialog.showModal();
    $("copy-button").focus();
}

async function copyCredentials() {
    if (!handover) return;
    const status = $("copy-status");
    try {
        await navigator.clipboard.writeText("Email: " + handover.email + "\nTemporary password: " + handover.password);
        status.textContent = "Credentials copied.";
    } catch (error) {
        // Clipboard blocked: select the password so it can be copied by hand
        window.getSelection().selectAllChildren($("cred-password"));
        status.textContent = "Couldn’t copy automatically. The password is selected: press Ctrl+C (or Cmd+C).";
    }
}

function closeCredentials() {
    handover = null;
    $("cred-email").textContent = "";
    $("cred-password").textContent = "";
    $("copy-status").textContent = "";
    credentialsDialog.close();
    $("create-button").focus();
}

// ---------- Promote an existing customer ----------
async function handlePromote(event) {
    event.preventDefault();
    const errorBox = $("promote-error");
    const input = $("promote-email");
    const email = input.value.trim().toLowerCase();
    errorBox.textContent = "";
    input.removeAttribute("aria-invalid");

    const problem = (text) => { errorBox.textContent = text; input.setAttribute("aria-invalid", "true"); input.focus(); };
    if (!EMAIL_PATTERN.test(email)) return problem("Enter a valid email address.");

    const button = $("promote-button");
    button.disabled = true;
    const { users, error } = await getUsers({ search: email, limit: 25 });
    button.disabled = false;
    if (error) return problem(error);

    const match = users.find((user) => (user.email || "").toLowerCase() === email);
    if (!match) return problem("No account with that email was found.");
    if (match.role !== ROLES.BUYER) return problem("That account is " + (ROLE_LABELS[match.role] || match.role) + ". Only customers can be made admins.");
    if (match.suspended) return problem("That account is suspended. Reactivate it first.");

    const name = (match.full_name || "").trim() || match.email;
    const ok = await confirmDialog({
        title: "Make " + name + " an admin?",
        message: "They will be able to review seller applications and manage users, artworks and reviews. They will no longer be able to shop.",
        confirmText: "Make admin",
    });
    if (!ok) return;

    await runAction(button, () => updateAdminRole(match.id, ROLES.ADMIN), name + " is now an admin.");
    promoteForm.reset();
}

// ---------- Start ----------
async function init() {
    const profile = await setupPage([ROLES.SUPER_ADMIN], ROUTES.adminManageAdmins);
    if (!profile) return;

    $("back-link").href = ROUTES.adminDashboard;

    $("create-button").addEventListener("click", () => {
        clearCreateErrors();
        createDialog.showModal();
        $("create-email").focus();
    });
    $("create-cancel").addEventListener("click", () => { createDialog.close(); createForm.reset(); clearCreateErrors(); });
    createForm.addEventListener("submit", handleCreate);

    $("copy-button").addEventListener("click", copyCredentials);
    $("cred-close").addEventListener("click", closeCredentials);
    // Escape must not dismiss the one-time password card by accident
    credentialsDialog.addEventListener("cancel", (event) => event.preventDefault());

    promoteForm.addEventListener("submit", handlePromote);
    await loadAccounts();
}

init();