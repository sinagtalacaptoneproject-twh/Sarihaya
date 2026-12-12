// Super Admin: Homepage Curation CMS (SA03). Images upload only on Save.
import { setupPage } from "../components/pageSetup.js";
import { el, makeButton } from "../components/adminList.js";
import {
    getSystemSettings, updateSystemSettings, uploadSystemAsset, validateSystemAsset,
    searchPublishedArtworks, searchActiveArtists,
} from "../services/adminService.js";
import { ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const MAX_BANNERS = 6;
const IMAGE_KEYS = ["desktop_image_url", "mobile_image_url"];
let banners = [];

const pickers = [
    { key: "artworks", column: "featured_artwork_ids", max: 12, search: searchPublishedArtworks,
        label: (a) => a.title + " by " + (a.artist_name || "Unknown artist"), items: [] },
    { key: "artists", column: "featured_artist_ids", max: 8, search: searchActiveArtists,
        label: (a) => a.full_name || "Unnamed artist", items: [] },
];

function showMessage(error, success = "") {
    $("page-error").textContent = error;
    $("page-success").textContent = success;
}

// Up / Down / Remove buttons for one item of an ordered list.
function orderButtons(list, index, name, redraw, fallbackFocus) {
    const move = (step) => {
        const [item] = list.splice(index, 1);
        list.splice(index + step, 0, item);
        redraw(index + step);
    };
    const up = makeButton("Up", "btn btn-secondary btn-sm", "Move " + name + " up", () => move(-1));
    const down = makeButton("Down", "btn btn-secondary btn-sm", "Move " + name + " down", () => move(1));
    const remove = makeButton("Remove", "btn btn-danger-outline btn-sm", "Remove " + name, () => {
        list.splice(index, 1);
        redraw();
        $(fallbackFocus).focus();
    });
    up.disabled = index === 0;
    down.disabled = index === list.length - 1;
    return [up, down, remove];
}

// ---------- Banners ----------
function renderBanners(focusIndex) {
    $("banner-list").replaceChildren(...banners.map((banner, index) => {
        const item = $("banner-template").content.firstElementChild.cloneNode(true);
        const name = "banner " + (index + 1);
        item.querySelector("legend").textContent = "Banner " + (index + 1);
        item.querySelectorAll("[data-field]").forEach((input) => {
            const field = input.dataset.field;
            const prop = input.type === "checkbox" ? "checked" : "value";
            input[prop] = banner[field];
            input.addEventListener("input", () => { banner[field] = input[prop]; });
        });
        IMAGE_KEYS.forEach((key) => {
            const preview = item.querySelector('[data-preview="' + key + '"]');
            const show = () => {
                const src = banner.pending[key]?.previewUrl || banner[key];
                if (src) preview.src = src;
                preview.hidden = !src;
            };
            const input = item.querySelector('[data-file="' + key + '"]');
            input.addEventListener("change", async () => {
                const file = input.files[0];
                if (!file) return;
                const problem = await validateSystemAsset(file, "banners");
                item.querySelector(".field-error").textContent = problem || "";
                if (problem) { input.value = ""; return; }
                banner.pending[key] = { file, previewUrl: URL.createObjectURL(file) };
                show();
            });
            show();
        });
        item.querySelector(".row-actions").append(...orderButtons(banners, index, name, renderBanners, "add-banner"));
        return item;
    }));
    $("add-banner").disabled = banners.length >= MAX_BANNERS;
    if (focusIndex !== undefined) $("banner-list").children[focusIndex]?.querySelector('[data-field="alt_text"]').focus();
}

function toBanner(saved = {}) {
    return {
        id: saved.id || crypto.randomUUID(),
        headline: saved.headline || "", cta_url: saved.cta_url || "", alt_text: saved.alt_text || "",
        desktop_image_url: saved.desktop_image_url || "", mobile_image_url: saved.mobile_image_url || "",
        active: saved.active !== false, pending: {},
    };
}

// Only http(s) or same-site paths (blocks javascript:, data: and //other-site).
function isSafeLink(link) {
    if (!link) return true;
    if (/^https?:\/\//i.test(link)) return true;
    return !/^[\\/]{2}|^[a-z][a-z0-9+.-]*:|\\|\s/i.test(link);
}

function validateBanners() {
    for (const [index, banner] of banners.entries()) {
        let problem = "";
        let selector = '[data-field="alt_text"]';
        if (!banner.desktop_image_url && !banner.pending.desktop_image_url) {
            problem = "Choose a desktop image.";
            selector = '[data-file="desktop_image_url"]';
        } else if (banner.alt_text.trim().length < 2) {
            problem = "Enter alt text (at least 2 characters).";
        } else if (!isSafeLink(banner.cta_url.trim())) {
            problem = "Enter an https:// address or a path on this site.";
            selector = '[data-field="cta_url"]';
        }
        if (problem) {
            const item = $("banner-list").children[index];
            item.querySelector(".field-error").textContent = problem;
            item.querySelector(selector).focus();
            return false;
        }
    }
    return true;
}

// ---------- Featured pickers ----------
function renderSelected(picker, focusIndex) {
    const list = $(picker.key + "-selected");
    list.replaceChildren(...picker.items.map((item, index) => {
        const name = item.missing ? "Unavailable item (remove it)" : picker.label(item);
        const row = el("li");
        const actions = el("div", "row-actions");
        actions.append(...orderButtons(picker.items, index, name,
            (next) => renderSelected(picker, next), picker.key + "-search"));
        row.append(el("span", "", name), actions);
        return row;
    }));
    if (!picker.items.length) list.append(el("li", "", "Nothing selected yet."));
    if (focusIndex !== undefined) list.children[focusIndex]?.querySelector("button:not(:disabled)")?.focus();
}

function setupSearch(picker) {
    const input = $(picker.key + "-search");
    const status = $(picker.key + "-status");
    const results = $(picker.key + "-results");
    let timer;
    let latest = 0;
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") event.preventDefault(); });
    input.addEventListener("input", () => {
        clearTimeout(timer);
        const request = ++latest;
        timer = setTimeout(async () => {
            const query = input.value.trim();
            results.replaceChildren();
            status.textContent = "";
            if (!query) return;
            const { items, error } = await picker.search(query);
            if (request !== latest) return;
            status.textContent = error || (items.length ? items.length + " found." : "No matches.");
            results.replaceChildren(...items.map((item) => {
                const row = el("li");
                const added = () => picker.items.some((chosen) => chosen.id === item.id);
                const button = makeButton(added() ? "Added" : "Add", "btn btn-secondary btn-sm", "Add " + picker.label(item), () => {
                    if (added()) return;
                    if (picker.items.length >= picker.max) { status.textContent = "You can feature up to " + picker.max + "."; return; }
                    picker.items.push(item);
                    renderSelected(picker);
                    button.textContent = "Added";
                    status.textContent = picker.label(item) + " added.";
                });
                row.append(el("span", "", picker.label(item)), button);
                return row;
            }));
        }, 300);
    });
}

async function fill(settings) {
    banners = (settings.hero_banners || []).map(toBanner);
    renderBanners();
    for (const picker of pickers) {
        const ids = settings[picker.column] || [];
        const { items, error } = await picker.search("", { ids });
        if (error) throw new Error(error);
        picker.items = ids.map((id) => items.find((item) => item.id === id) || { id, missing: true });
        renderSelected(picker);
    }
}

// ---------- Save ----------
async function handleSave(event) {
    event.preventDefault();
    showMessage("");
    document.querySelectorAll("#banner-list .field-error").forEach((node) => { node.textContent = ""; });
    if (!validateBanners()) return showMessage("Fix the selected banner field.");

    const button = $("save-button");
    button.disabled = true;
    button.textContent = "Saving...";
    try {
        for (const banner of banners) {
            for (const key of IMAGE_KEYS) {
                if (!banner.pending[key]) continue;
                const { url, error } = await uploadSystemAsset(banner.pending[key].file, "banners");
                if (error) return showMessage(error + " Nothing was saved.");
                URL.revokeObjectURL(banner.pending[key].previewUrl);
                banner[key] = url;
                delete banner.pending[key]; // a retry will not upload it twice
            }
        }
        const updates = {
            hero_banners: banners.map(({ pending, ...banner }) => ({
                ...banner,
                alt_text: banner.alt_text.trim(), headline: banner.headline.trim(), cta_url: banner.cta_url.trim(),
            })),
        };
        pickers.forEach((picker) => {
            updates[picker.column] = picker.items.filter((item) => !item.missing).map((item) => item.id);
        });
        const { error, unchanged } = await updateSystemSettings(updates, "update_homepage_curation");
        if (error) return showMessage(error);
        showMessage("", unchanged ? "Nothing was changed." : "Homepage curation saved.");
        $("page-title").focus();
    } finally {
        button.disabled = false;
        button.textContent = "Save changes";
    }
}

async function init() {
    const profile = await setupPage([ROLES.SUPER_ADMIN], ROUTES.adminHomepageCuration);
    if (!profile) return;
    $("back-link").href = ROUTES.adminDashboard;
    $("add-banner").addEventListener("click", () => {
        banners.push(toBanner());
        renderBanners(banners.length - 1);
    });
    pickers.forEach(setupSearch);
    $("curation-form").addEventListener("submit", handleSave);

    const { settings, error } = await getSystemSettings();
    $("load-status").textContent = "";
    if (error) return showMessage(error);
    try {
        await fill(settings);
        $("curation-form").hidden = false;
    } catch (failure) {
        showMessage(failure.message); // keep the form hidden so a save cannot wipe selections
    }
}

init();