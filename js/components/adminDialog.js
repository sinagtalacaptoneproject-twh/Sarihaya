// ============================================================
// Friendly confirmation boxes for admin actions (instead of the browser's plain confirm/prompt).
// Built on the native <dialog> element: it traps focus, closes with Escape and works with a keyboard.
//
//   const ok = await confirmDialog({ title, message, confirmText, danger: true });
//   const reason = await promptDialog({ title, message, label, confirmText, validate });  // null if cancelled
// ============================================================

function buildDialog(title, message) {
    const dialog = document.createElement("dialog");
    dialog.className = "admin-dialog";

    const heading = document.createElement("h2");
    heading.id = "dialog-title-" + Math.random().toString(36).slice(2, 8);
    heading.textContent = title;
    dialog.setAttribute("aria-labelledby", heading.id);

    const text = document.createElement("p");
    text.textContent = message;

    const body = document.createElement("div");
    body.className = "dialog-body";
    body.append(heading, text);

    return { dialog, body };
}

function buildActions(confirmText, danger, onCancel) {
    const actions = document.createElement("div");
    actions.className = "dialog-actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-secondary";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", onCancel);

    const confirm = document.createElement("button");
    confirm.type = "submit";
    confirm.className = "btn " + (danger ? "btn-danger" : "btn-primary");
    confirm.textContent = confirmText;

    actions.append(cancel, confirm);
    return { actions, confirm, cancel };
}

// Yes/no question. Returns true when confirmed.
export function confirmDialog({ title, message, confirmText = "Confirm", danger = false }) {
    return new Promise((resolve) => {
        const { dialog, body } = buildDialog(title, message);
        const form = document.createElement("form");
        form.method = "dialog";

        const { actions, cancel } = buildActions(confirmText, danger, () => dialog.close("cancel"));
        form.append(body, actions);
        dialog.appendChild(form);

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            dialog.close("confirm");
        });
        dialog.addEventListener("close", () => {
            resolve(dialog.returnValue === "confirm");
            dialog.remove();
        });

        document.body.appendChild(dialog);
        dialog.showModal();
        cancel.focus(); // the safe choice is focused first
    });
}

// Asks for a written answer. validate(text) returns a problem message or "". Returns the text, or null if cancelled.
export function promptDialog({ title, message, label, confirmText = "Submit", danger = false, validate, maxLength = 500 }) {
    return new Promise((resolve) => {
        const { dialog, body } = buildDialog(title, message);
        const form = document.createElement("form");
        form.method = "dialog";
        form.noValidate = true;

        const field = document.createElement("div");
        field.className = "field";
        const fieldLabel = document.createElement("label");
        fieldLabel.textContent = label;
        const input = document.createElement("textarea");
        input.id = "dialog-input-" + Math.random().toString(36).slice(2, 8);
        input.maxLength = maxLength;
        fieldLabel.htmlFor = input.id;
        const error = document.createElement("p");
        error.className = "field-error";
        error.setAttribute("role", "alert");
        const count = document.createElement("p");
        count.className = "dialog-count";
        count.textContent = "0 / " + maxLength;
        input.addEventListener("input", () => {
            count.textContent = input.value.length + " / " + maxLength;
            error.textContent = "";
            input.removeAttribute("aria-invalid");
        });
        field.append(fieldLabel, input, error, count);
        body.appendChild(field);

        const { actions } = buildActions(confirmText, danger, () => dialog.close("cancel"));
        form.append(body, actions);
        dialog.appendChild(form);

        let answer = null; // kept apart from returnValue so a reason like "cancel" is never mistaken for Cancel
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            const problem = validate ? validate(input.value) : "";
            if (problem) {
                error.textContent = problem.replace(/^Error: /, "");
                input.setAttribute("aria-invalid", "true");
                input.focus();
                return;
            }
            answer = input.value;
            dialog.close("confirm");
        });
        dialog.addEventListener("close", () => {
            resolve(answer);
            dialog.remove();
        });

        document.body.appendChild(dialog);
        dialog.showModal();
        input.focus();
    });
}