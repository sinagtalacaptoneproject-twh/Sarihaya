// ============================================================
// Super Admin: System Branding & Logo CMS (SA02).
// Edits public.system_settings (logos, favicon, site title and site-wide wording).
// Images are chosen here but only uploaded when the form is saved, so cancelling never leaves stray files.
// Every logo / favicon needs alt text. Each save writes an audit-log entry (done in adminService.js).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import {
    getSystemSettings, updateSystemSettings, uploadSystemAsset, validateSystemAsset,
} from "../services/adminService.js";
import { ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const form = $("branding-form");
const pageError = $("page-error");
const pageSuccess = $("page-success");
const loadStatus = $("load-status");
const saveButton = $("save-button");

const staticImage = (name) => new URL("../../assets/images/" + name, import.meta.url).pathname;

// key matches the ids in system-branding.html ("{key}-file", "{key}-alt", ...).
const ASSETS = [
    { key: "header", label: "Primary header logo", urlColumn: "logo_header_url", altColumn: "logo_header_alt", folder: "logos", fallback: staticImage("logo2.svg") },
    { key: "footer-light", label: "Light footer logo", urlColumn: "logo_light_url", altColumn: "logo_light_alt", folder: "logos", fallback: staticImage("logo2-light.svg") },
    { key: "footer-dark", label: "Dark footer logo", urlColumn: "logo_dark_url", altColumn: "logo_dark_alt", folder: "logos", fallback: null },
    { key: "favicon", label: "Browser favicon", urlColumn: "favicon_url", altColumn: "favicon_alt", folder: "favicon", fallback: null },
];

const TEXT_FIELDS = [
    { column: "site_title", id: "site-title", label: "System title", max: 100, required: true },
    { column: "announcement_bar", id: "announcement", label: "Announcement bar text", max: 300 },
    { column: "footer_text", id: "footer-text", label: "Global footer copy", max: 500 },
    { column: "partner_copy", id: "partner-copy", label: "Partner attribution copy", max: 500 },
    { column: "about_content", id: "about-content", label: "About page narrative", max: 10000 },
];

const ALT_MIN = 2;
const ALT_MAX = 150;

let current = null;   // the settings row as last saved
const pending = {};   // key -> { file, previewUrl }   (chosen but not uploaded yet)
const removed = {};   // key -> true when the custom image is to be removed

function showMessage(error, success = "") {
    pageError.textContent = error;
    pageSuccess.textContent = success;
}

// ---------- Images ----------
function savedUrl(asset) {
    return removed[asset.key] ? null : (current && current[asset.urlColumn]) || null;
}

function hasImage(asset) {
    return Boolean(pending[asset.key] || savedUrl(asset));
}

function renderAsset(asset) {
    const { key } = asset;
    const img = $(key + "-preview");
    const empty = $(key + "-preview-empty");
    const status = $(key + "-status");
    const removeButton = $(key + "-remove");

    const chosen = pending[key];
    const url = chosen ? chosen.previewUrl : savedUrl(asset);
    const shown = url || asset.fallback;

    if (shown) {
        img.src = shown;
        img.alt = $(key + "-alt").value.trim() || "Preview of " + asset.label.toLowerCase();
        img.hidden = false;
        empty.hidden = true;
    } else {
        img.removeAttribute("src");
        img.hidden = true;
        empty.hidden = false;
    }

    if (chosen) {
        status.textContent = "New file selected: " + chosen.file.name + ". It will be uploaded when you save.";
    } else if (savedUrl(asset)) {
        status.textContent = "Custom image in use.";
    } else if (removed[key]) {
        status.textContent = "The custom image will be removed when you save. The default will be used.";
    } else {
        status.textContent = asset.fallback ? "Using the default image." : "No image set. The default is used.";
    }
    removeButton.hidden = !(chosen || savedUrl(asset));
}

async function handleFileChosen(asset, input) {
    const { key } = asset;
    const errorBox = $(key + "-file-error");
    errorBox.textContent = "";
    input.removeAttribute("aria-invalid");

    const file = input.files && input.files[0];
    if (!file) return;

    const problem = await validateSystemAsset(file, asset.folder);
    if (problem) {
        errorBox.textContent = problem;
        input.setAttribute("aria-invalid", "true");
        input.value = "";
        return;
    }
    if (pending[key]) URL.revokeObjectURL(pending[key].previewUrl);
    pending[key] = { file, previewUrl: URL.createObjectURL(file) };
    delete removed[key];
    renderAsset(asset);
}

function handleRemove(asset) {
    const { key } = asset;
    if (pending[key]) {
        URL.revokeObjectURL(pending[key].previewUrl);
        delete pending[key];
        $(key + "-file").value = "";
    } else {
        removed[key] = true;
    }
    $(key + "-alt-error").textContent = "";
    renderAsset(asset);
    $(key + "-file").focus();
}

// ---------- Text counters ----------
function updateCount(field) {
    const length = $(field.id).value.length;
    $(field.id + "-count").textContent = length + " of " + field.max + " characters";
}

// ---------- Fill / read the form ----------
function fillForm(settings) {
    current = settings;
    Object.keys(pending).forEach((key) => { URL.revokeObjectURL(pending[key].previewUrl); delete pending[key]; });
    Object.keys(removed).forEach((key) => delete removed[key]);

    ASSETS.forEach((asset) => {
        $(asset.key + "-file").value = "";
        $(asset.key + "-file-error").textContent = "";
        $(asset.key + "-alt-error").textContent = "";
        $(asset.key + "-alt").value = settings[asset.altColumn] || "";
        renderAsset(asset);
    });
    TEXT_FIELDS.forEach((field) => {
        $(field.id).value = settings[field.column] || "";
        $(field.id + "-error").textContent = "";
        updateCount(field);
    });
}

function clearErrors() {
    form.querySelectorAll(".field-error").forEach((node) => { node.textContent = ""; });
    form.querySelectorAll("[aria-invalid]").forEach((node) => node.removeAttribute("aria-invalid"));
}

function fail(inputId, errorId, text) {
    $(errorId).textContent = text;
    $(inputId).setAttribute("aria-invalid", "true");
    return inputId;
}

// Returns the id of the first invalid input, or null when everything is fine.
function validate() {
    clearErrors();
    const bad = [];

    ASSETS.forEach((asset) => {
        if (!hasImage(asset)) return;
        const alt = $(asset.key + "-alt").value.trim();
        if (alt.length < ALT_MIN) {
            bad.push(fail(asset.key + "-alt", asset.key + "-alt-error", "Enter alt text for the " + asset.label.toLowerCase() + " (at least " + ALT_MIN + " characters)."));
        } else if (alt.length > ALT_MAX) {
            bad.push(fail(asset.key + "-alt", asset.key + "-alt-error", "Alt text must be " + ALT_MAX + " characters or fewer."));
        }
    });

    TEXT_FIELDS.forEach((field) => {
        const value = $(field.id).value.trim();
        if (field.required && value.length === 0) {
            bad.push(fail(field.id, field.id + "-error", "Enter the " + field.label.toLowerCase() + "."));
        } else if (value.length > field.max) {
            bad.push(fail(field.id, field.id + "-error", field.label + " must be " + field.max + " characters or fewer."));
        }
    });

    if (bad.length > 0) {
        $(bad[0]).focus();
        return false;
    }
    return true;
}

// ---------- Save ----------
async function handleSave(event) {
    event.preventDefault();
    showMessage("");
    if (!validate()) {
        showMessage("Some fields need fixing. The first one is selected.");
        return;
    }

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";
    try {
        const updates = {};

        // 1. Upload any newly chosen images first. If one fails, nothing is saved.
        for (const asset of ASSETS) {
            const chosen = pending[asset.key];
            if (chosen) {
                const { url, error } = await uploadSystemAsset(chosen.file, asset.folder);
                if (error) {
                    $(asset.key + "-file-error").textContent = error;
                    $(asset.key + "-file").setAttribute("aria-invalid", "true");
                    $(asset.key + "-file").focus();
                    showMessage("The " + asset.label.toLowerCase() + " could not be uploaded, so nothing was saved.");
                    return;
                }
                updates[asset.urlColumn] = url;
            } else if (removed[asset.key]) {
                updates[asset.urlColumn] = null;
            }
            // The alt text is kept only while there is an image
            updates[asset.altColumn] = hasImage(asset) ? $(asset.key + "-alt").value.trim() : null;
        }

        // 2. Text fields (blank = null = built-in default)
        TEXT_FIELDS.forEach((field) => {
            updates[field.column] = $(field.id).value.trim() || null;
        });

        // 3. Save + audit log
        const { settings, error, unchanged } = await updateSystemSettings(updates);
        if (settings) fillForm(settings); // also when only the audit entry failed: the settings did save
        if (error) {
            showMessage(error);
            return;
        }
        showMessage("", unchanged ? "Nothing was changed." : "Branding saved. Pages pick up the changes the next time they load.");
        $("page-title").focus();
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save changes";
    }
}

// ---------- Start ----------
async function init() {
    const profile = await setupPage([ROLES.SUPER_ADMIN], ROUTES.adminBranding);
    if (!profile) return;

    $("back-link").href = ROUTES.adminDashboard;

    ASSETS.forEach((asset) => {
        const input = $(asset.key + "-file");
        input.addEventListener("change", () => handleFileChosen(asset, input));
        $(asset.key + "-remove").addEventListener("click", () => handleRemove(asset));
        // Keep the preview's alt text in step with what is typed
        $(asset.key + "-alt").addEventListener("input", () => renderAsset(asset));
    });
    TEXT_FIELDS.forEach((field) => $(field.id).addEventListener("input", () => updateCount(field)));

    form.addEventListener("submit", handleSave);
    $("discard-button").addEventListener("click", () => {
        if (current) fillForm(current);
        showMessage("", "Changes discarded.");
    });

    const { settings, error } = await getSystemSettings();
    loadStatus.textContent = "";
    if (error) {
        showMessage(error);
        return;
    }
    fillForm(settings);
    form.hidden = false;
}

init();