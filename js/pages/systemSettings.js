// Super Admin: Platform Taxonomies & Global Timers (SA04). Labels are archived, never deleted.
import { setupPage } from "../components/pageSetup.js";
import { el, makeButton, createBadge } from "../components/adminList.js";
import {
    getTaxonomies, addTaxonomy, toggleTaxonomyActive, getSystemSettings, updateSystemTimers,
} from "../services/adminService.js";
import { ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const PANELS = [
    { type: "medium", title: "Approved artwork mediums and categories" },
    { type: "disability", title: "PWD disability classifications" },
];
const TIMERS = ["low_stock_threshold", "unpaid_order_expiry_hours", "commission_quote_expiry_days"];

function showMessage(error, success = "") {
    $("page-error").textContent = error;
    $("page-success").textContent = success;
}

// ---------- Taxonomies ----------
async function loadList(type, focusId) {
    const list = $(type + "-list");
    const { items, error } = await getTaxonomies(type);
    if (error) return list.replaceChildren(el("li", "", error));
    if (!items.length) return list.replaceChildren(el("li", "", "No labels yet. Add the first one."));

    list.replaceChildren(...items.map((item) => {
        const action = item.is_active ? "Archive" : "Restore";
        const button = makeButton(action, "btn btn-secondary btn-sm", action + " " + item.label, async () => {
            button.disabled = true;
            showMessage("");
            const result = await toggleTaxonomyActive(item.id, !item.is_active);
            showMessage(result.error || "", result.error ? "" : item.label + (item.is_active ? " archived." : " restored."));
            await loadList(type, item.id);
        });
        button.dataset.id = item.id;
        const name = el("span", "", item.label + " ");
        name.appendChild(createBadge(item.is_active ? "Active" : "Archived", item.is_active ? "good" : ""));
        const row = el("li");
        row.append(name, button);
        return row;
    }));
    if (focusId) list.querySelector('[data-id="' + focusId + '"]')?.focus();
}

function createPanel({ type, title }) {
    const panel = el("section", "panel");
    panel.innerHTML = `
        <div class="panel-head"><h2 id="${type}-heading">${title}</h2></div>
        <div class="panel-body">
            <form class="filter-bar" novalidate>
                <div class="field">
                    <label for="${type}-input">New label</label>
                    <input type="text" id="${type}-input" maxlength="100" autocomplete="off" aria-describedby="${type}-error" />
                    <p id="${type}-error" class="field-error" role="alert"></p>
                </div>
                <div class="field"><button type="submit" class="btn btn-primary">Add</button></div>
            </form>
            <ul id="${type}-list" class="tax-list" aria-labelledby="${type}-heading"><li>Loading...</li></ul>
        </div>`;
    panel.querySelector("form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const input = $(type + "-input");
        const button = event.submitter || panel.querySelector('[type="submit"]');
        const label = input.value.trim().replace(/\s+/g, " ");
        const errorBox = $(type + "-error");
        errorBox.textContent = label.length < 2 ? "Enter at least 2 characters." : "";
        showMessage("");
        if (errorBox.textContent) return input.focus();

        button.disabled = true;
        const { error } = await addTaxonomy(type, label);
        button.disabled = false;
        if (error) errorBox.textContent = error;
        else {
            input.value = "";
            showMessage("", label + " added.");
            await loadList(type);
        }
        input.focus();
    });
    return panel;
}

// ---------- Timers ----------
function fillTimers(settings) {
    TIMERS.forEach((key) => { $(key).value = settings[key]; });
}

async function saveTimers(event) {
    event.preventDefault();
    showMessage("");
    const values = {};
    let firstBad = null;
    TIMERS.forEach((key) => {
        const input = $(key);
        const value = Number(input.value);
        const valid = input.value.trim() !== "" && Number.isInteger(value)
            && value >= Number(input.min) && value <= Number(input.max);
        $(key + "-error").textContent = valid ? "" : "Enter a whole number from " + input.min + " to " + input.max + ".";
        input.setAttribute("aria-invalid", String(!valid));
        if (!valid) firstBad = firstBad || input;
        values[key] = value;
    });
    if (firstBad) return firstBad.focus();

    const button = $("timers-save");
    button.disabled = true;
    const { settings, error, unchanged } = await updateSystemTimers(values);
    button.disabled = false;
    if (settings) fillTimers(settings);
    showMessage(error || "", error ? "" : unchanged ? "Nothing was changed." : "Rules saved.");
}

async function init() {
    const profile = await setupPage([ROLES.SUPER_ADMIN], ROUTES.adminSettings);
    if (!profile) return;
    $("back-link").href = ROUTES.adminDashboard;
    $("taxonomies").append(...PANELS.map(createPanel));
    PANELS.forEach(({ type }) => loadList(type));
    $("timers-form").addEventListener("submit", saveTimers);

    const { settings, error } = await getSystemSettings();
    $("timers-status").textContent = error || "";
    if (error) return;
    fillTimers(settings);
    $("timers-form").hidden = false;
}

init();