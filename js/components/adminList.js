// ============================================================
// Small helpers shared by the admin pages (Applications, Users, Artworks and Reviews).
// Everything is set with textContent, so text typed by users can never inject HTML.
// ============================================================

// Build an element with an optional class and text.
export function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}

// "Maria Santos" -> "MS", "maria@example.com" -> "M".
export function getInitials(text) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return "?";
    const first = Array.from(words[0])[0] || "?";
    const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : "";
    return (first + last).toUpperCase();
}

// Round avatar with initials. options: { large, tone: "gold" | "red" }.
export function createAvatar(name, { large = false, tone = "" } = {}) {
    const avatar = el("span", "avatar-initials" + (large ? " avatar-initials--lg" : "") + (tone ? " avatar-initials--" + tone : ""), getInitials(name));
    avatar.setAttribute("aria-hidden", "true");
    return avatar;
}

// Small status pill. tone: "good" | "bad" | "warn" | "dark" | "" (neutral).
export function createBadge(text, tone = "") {
    return el("span", "badge-status" + (tone ? " badge-status--" + tone : ""), text);
}

// Header of a record card: avatar/thumbnail on the left, title + subtitle, badges on the right.
export function createRecordHead({ lead, title, subtitle, badges = [] }) {
    const head = el("div", "record-head");
    if (lead) head.appendChild(lead);

    const text = el("div", "record-title");
    text.appendChild(el("h2", "", title));
    if (subtitle) text.appendChild(el("p", "record-sub", subtitle));
    head.appendChild(text);

    if (badges.length > 0) {
        const wrap = el("div", "record-badges");
        badges.forEach((badge) => wrap.appendChild(badge));
        head.appendChild(wrap);
    }
    return head;
}

// A neat "label / value" grid. rows: [[label, value, { wide: true }], ...]
export function createMeta(rows) {
    const list = el("dl", "meta-grid");
    rows.forEach(([label, value, options = {}]) => {
        const empty = value === null || value === undefined || value === "";
        const item = el("div", "meta-item" + (options.wide ? " meta-item--wide" : ""));
        item.appendChild(el("dt", "", label));
        item.appendChild(el("dd", empty ? "is-empty" : "", empty ? "-" : String(value)));
        list.appendChild(item);
    });
    return list;
}

// Add a "Label: value" line to a card (kept for older pages).
export function addLine(parent, label, value) {
    const line = document.createElement("p");
    line.textContent = label + ": " + (value === null || value === undefined || value === "" ? "-" : value);
    parent.appendChild(line);
    return line;
}

// Build a button.
export function makeButton(text, className, ariaLabel, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn " + className;
    button.textContent = text;
    if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
    button.addEventListener("click", onClick);
    return button;
}

// "Maria Santos (maria@example.com)" for a joined profile row.
export function personText(person) {
    if (!person) return "-";
    const name = (person.full_name || "").trim();
    if (name && person.email) return name + " (" + person.email + ")";
    return name || person.email || "-";
}

// Just the display name of a joined profile row.
export function personName(person) {
    if (!person) return "";
    return (person.full_name || "").trim() || person.email || "";
}

// "★★★★☆" for a rating from 1 to 5 (the number is also given in words for screen readers).
export function createStars(rating) {
    const value = Math.max(0, Math.min(5, Number(rating) || 0));
    const stars = el("span", "stars", "\u2605".repeat(value) + "\u2606".repeat(5 - value));
    stars.setAttribute("role", "img");
    stars.setAttribute("aria-label", value + " out of 5 stars");
    return stars;
}

// Run a filter form: calls onChange when the form is submitted, a select changes,
// or (after a short pause) the person stops typing in a search box.
export function setupFilters(form, onChange) {
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        onChange();
    });
    form.querySelectorAll("select").forEach((select) => select.addEventListener("change", onChange));

    let timer = null;
    form.querySelectorAll('input[type="search"]').forEach((input) => {
        input.addEventListener("input", () => {
            clearTimeout(timer);
            timer = setTimeout(onChange, 400);
        });
    });
}