// ============================================================
// Shared pieces of the admin tables: the table itself (with "Show more"), filters that are
// remembered in the address, and the "information about this user" panel.
// Everything is set with textContent, so text typed by users can never inject HTML.
// ============================================================
import { el, createAvatar, createBadge, createMeta, makeButton } from "./adminList.js";
import { formatDateTime, formatDate } from "../utils/formatters.js";
import { ROLES, ROLE_LABELS, PAGE_SIZE } from "../config/constants.js";

export const ROLE_TONES = { [ROLES.SUPER_ADMIN]: "dark", [ROLES.ADMIN]: "dark", [ROLES.ARTIST]: "warn" };

export function displayName(user) {
    return (user && ((user.full_name || "").trim() || user.email)) || "Unknown user";
}

export function roleBadge(user) {
    return createBadge(ROLE_LABELS[user.role] || user.role || "Unknown", ROLE_TONES[user.role] || "");
}

export function statusBadge(user) {
    return user.suspended ? createBadge("Suspended", "bad") : createBadge("Active", "good");
}

// The "User" column: avatar, name (a link to that user's information) and email.
export function userCell(user, href) {
    const wrap = el("div", "user-cell");
    wrap.appendChild(createAvatar(displayName(user)));
    const text = el("div", "user-cell-text");
    const name = el(href ? "a" : "span", "user-cell-name", displayName(user));
    if (href) name.href = href;
    text.appendChild(name);
    if (user.email && user.email !== displayName(user)) text.appendChild(el("span", "user-cell-sub", user.email));
    wrap.appendChild(text);
    return wrap;
}

// columns: [{ label, cell(row) -> text or element }]
export function createTable({ columns, noun, emptyText }) {
    const body = document.getElementById("table-body");
    const head = document.getElementById("table-head");
    const status = document.getElementById("list-status");
    const more = document.getElementById("more-button");
    let rows = [];
    let shown = 0;

    const headRow = document.createElement("tr");
    columns.forEach((column) => {
        const th = el("th", "", column.label);
        th.scope = "col";
        headRow.appendChild(th);
    });
    head.replaceChildren(headRow);

    function addRows() {
        rows.slice(shown, shown + PAGE_SIZE.list).forEach((row) => {
            const tr = document.createElement("tr");
            columns.forEach((column) => {
                const td = document.createElement("td");
                td.dataset.label = column.label; // shown beside the value on phones
                const value = column.cell(row);
                if (value instanceof Node) td.appendChild(value);
                else td.textContent = value === null || value === undefined || value === "" ? "-" : String(value);
                tr.appendChild(td);
            });
            body.appendChild(tr);
        });
        shown = body.children.length;
        more.hidden = shown >= rows.length;
        status.textContent = rows.length === 0
            ? emptyText
            : "Showing " + shown + " of " + rows.length + " " + noun + (rows.length === 1 ? "" : "s") + ".";
    }

    more.addEventListener("click", addRows);

    return {
        show(nextRows) {
            const keep = shown; // after an action, keep as many rows open as before
            rows = nextRows;
            shown = 0;
            body.replaceChildren();
            addRows();
            while (shown < Math.min(keep, rows.length)) addRows();
        },
    };
}

// Filters are read from the address and written back to it, so Back returns to the same view.
export function setupTableFilters(form, onChange) {
    const params = new URLSearchParams(window.location.search);
    [...form.elements].forEach((field) => {
        if (field.name && params.has(field.name)) field.value = params.get(field.name);
    });
    // Phones show a "Filters" button that opens everything except the search box
    const toggle = el("button", "filter-toggle");
    toggle.type = "button";
    toggle.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>';
    toggle.setAttribute("aria-expanded", "false");
    toggle.addEventListener("click", () => {
        toggle.setAttribute("aria-expanded", String(form.classList.toggle("is-open")));
    });
    form.querySelector(".field--search").after(toggle);

    // A field is "in use" when it differs from its starting value
    const changed = (field) => field.tagName === "SELECT" ? field.selectedIndex > 0 : field.value !== "";
    const refresh = () => {
        const used = [...form.elements].filter((field) => field.name && changed(field));
        const count = used.filter((field) => field.type !== "search").length;
        const label = count ? "Filters, " + count + " active" : "Filters";
        toggle.setAttribute("aria-label", label);
        toggle.title = label;
        toggle.dataset.count = count || "";
        form.querySelector(".filter-clear").disabled = used.length === 0;
    };
    refresh();

    const apply = () => {
        refresh();
        const next = new URLSearchParams(window.location.search);
        [...form.elements].forEach((field) => {
            if (!field.name) return;
            if (field.value) next.set(field.name, field.value);
            else next.delete(field.name);
        });
        const query = next.toString();
        window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : ""));
        onChange();
    };
    form.addEventListener("submit", (event) => { event.preventDefault(); apply(); });
    form.addEventListener("input", apply);
    form.addEventListener("reset", () => setTimeout(apply));
}

// Short date for table cells: "Apr 1, 2026".
export function shortDate(value) {
    return value ? formatDate(new Date(value).toLocaleDateString("en-CA")) : "";
}

// Fixed drawings only: never put user text in here.
const ICONS = {
    unpublish: '<path d="M9.9 4.2A10.9 10.9 0 0 1 12 4c6.5 0 10 8 10 8a17.6 17.6 0 0 1-2.4 3.4M6.6 6.6C3.6 8.6 2 12 2 12s3.5 8 10 8a10.7 10.7 0 0 0 5.4-1.4M14.1 14.1a3 3 0 0 1-4.2-4.2M2 2l20 20"/>',
    restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
};

// A small icon button. The words are kept as its tooltip and for screen readers.
export function iconButton(icon, label, className, onClick) {
    const button = makeButton("", className + " btn-sm btn-icon", label, onClick);
    button.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[icon] + "</svg>";
    button.title = label;
    return button;
}

// The lists arrive newest first, so "Oldest" is the same list turned around.
export function byDate(list, form) {
    return form.elements.sort.value === "old" ? [...list].reverse() : list;
}

// Does this user match the search box?
export function matchesUser(user, text) {
    const wanted = text.trim().toLowerCase();
    return !wanted || ((user.full_name || "") + " " + (user.email || "")).toLowerCase().includes(wanted);
}

// The selected user's information, above their table. extra: [[label, value], ...]
export function showUserPanel(user, extra = [], action = null) {
    const panel = document.getElementById("user-panel");
    const head = el("div", "record-head");
    head.appendChild(createAvatar(displayName(user), { large: true }));
    const title = el("div", "record-title");
    title.append(el("h2", "", displayName(user)), el("p", "record-sub", user.email));
    const badges = el("div", "record-badges");
    badges.append(roleBadge(user), statusBadge(user));
    head.append(title, badges);

    const body = el("div", "record-body");
    body.appendChild(createMeta([
        ["Joined", user.created_at ? formatDateTime(user.created_at) : ""],
        ...(user.suspended && user.suspended_at ? [["Suspended since", formatDateTime(user.suspended_at)]] : []),
        ...extra,
        ["User ID", user.id],
    ]));

    panel.replaceChildren(head, body);
    if (action) {
        const actions = el("div", "record-actions");
        actions.appendChild(action);
        panel.appendChild(actions);
    }
    panel.hidden = false;
}

// Switch a page from "all users" to one user: heading, back link and title.
export function showDetailHeading(title, listHref) {
    document.getElementById("page-title").textContent = title;
    document.getElementById("page-lead").hidden = true;
    const back = document.getElementById("back-link");
    back.href = listHref;
    back.textContent = "Back to all users";
    document.title = title + " | Sarihaya";
}
