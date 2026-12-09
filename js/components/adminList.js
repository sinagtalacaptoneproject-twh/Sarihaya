// ============================================================
// Small helpers shared by the admin list pages (Manage Users, Artworks and Reviews).
// Everything is set with textContent, so text typed by users can never inject HTML.
// ============================================================

// Add a "Label: value" line to a card.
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

// Run a filter form: calls onChange when the form is submitted or a select changes.
export function setupFilters(form, onChange) {
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        onChange();
    });
    form.querySelectorAll("select").forEach((select) => select.addEventListener("change", onChange));
}