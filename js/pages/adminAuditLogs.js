// Super Admin: Audit Logs (read-only) and Escalated Refund Overrides (SA05).
import { setupPage } from "../components/pageSetup.js";
import { el, makeButton } from "../components/adminList.js";
import { createTable, displayName } from "../components/adminTable.js";
import { promptDialog } from "../components/adminDialog.js";
import { getAuditLogs, getEscalatedDisputes, overrideOrderRefund, listAdminAccounts } from "../services/adminService.js";
import { formatDateTime, formatPrice } from "../utils/formatters.js";
import { ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const ACTIONS = [
    "create_admin", "admin_promoted", "admin_demoted", "user_suspended", "user_reactivated", "artwork_hidden",
    "seller_application_approved", "seller_application_rejected", "review_report_dismissed",
    "review_report_review_deleted", "refund_overridden", "update_system_settings", "update_homepage_curation",
    "update_system_timers", "add_taxonomy", "archive_taxonomy", "restore_taxonomy",
];
const actionLabel = (value) => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const actorName = (log) => (log.actor ? displayName(log.actor) : "System (manual database action)");
const target = (log) => log.target_table + (log.target_id ? " · " + log.target_id : "");
let page = 1;
let latest = 0;
let table;

function showMessage(error, success = "") {
    $("page-error").textContent = error;
    $("page-success").textContent = success;
}

function filters() {
    return Object.fromEntries(new FormData($("log-filters")));
}

// ---------- Tab 1: logs ----------
function detailsCell(log) {
    const details = el("details", "admin-details");
    details.append(el("summary", "", "View details"), el("pre", "log-json", JSON.stringify(log.details, null, 2)));
    return details;
}

async function loadLogs() {
    const request = ++latest;
    $("list-status").textContent = "Loading...";
    $("prev-page").disabled = $("next-page").disabled = true;
    const { logs, total, error } = await getAuditLogs({ ...filters(), page, pageSize: PAGE_SIZE.list });
    if (request !== latest) return; // the filters changed meanwhile
    table.show(logs);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE.list));
    $("list-status").textContent = error || (total ? total + (total === 1 ? " entry." : " entries.") : "No entries match.");
    $("page-number").textContent = "Page " + page + " of " + pages;
    $("prev-page").disabled = page <= 1;
    $("next-page").disabled = page >= pages;
}

// Quotes every value and defuses spreadsheet formulas.
function csvValue(value) {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
}

async function exportCsv() {
    const button = $("export-button");
    button.disabled = true;
    showMessage("");
    const wanted = filters();
    const rows = [["Timestamp", "Admin name", "Admin email", "Action type", "Target table", "Target ID", "Details"]];
    try {
        for (let next = 1; ; next++) {
            const { logs, total, error } = await getAuditLogs({ ...wanted, page: next, pageSize: 500 });
            if (error) return showMessage(error);
            logs.forEach((log) => rows.push([log.created_at, actorName(log), log.actor?.email, log.action_type,
                log.target_table, log.target_id, JSON.stringify(log.details)]));
            if (!logs.length || rows.length - 1 >= total) break;
        }
        const csv = "\uFEFF" + rows.map((row) => row.map(csvValue).join(",")).join("\r\n");
        const link = el("a");
        link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        link.download = "audit-logs-" + new Date().toLocaleDateString("en-CA") + ".csv";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        showMessage("", "Exported " + (rows.length - 1) + " entries.");
    } finally {
        button.disabled = false;
    }
}

// ---------- Tab 2: refunds ----------
async function inspect(order, button) {
    const reason = await promptDialog({
        title: "Override refund for " + order.order_number,
        message: "Total " + formatPrice(order.total) + " · " + order.payment_method.replace("_", " ")
            + " · order " + order.status + " · buyer " + displayName(order.buyer) + " (" + (order.buyer?.email || "no email")
            + ") · artist " + displayName(order.artist) + " · cancel reason: " + (order.cancel_reason || "none")
            + ". This marks the order refunded; it does not send any money.",
        label: "Written justification (5 to 500 characters)",
        confirmText: "Mark as refunded",
        danger: true,
        validate: (text) => (text.trim().length < 5 ? "Enter at least 5 characters." : ""),
    });
    if (reason === null) return;
    button.disabled = true;
    showMessage("");
    const { error } = await overrideOrderRefund(order.id, reason.trim());
    showMessage(error || "", error ? "" : order.order_number + " marked as refunded.");
    await loadRefunds();
    $("refunds-heading").focus();
}

async function loadRefunds() {
    const { orders, error } = await getEscalatedDisputes();
    $("refund-status").textContent = error || (orders.length ? orders.length + " waiting." : "No orders have a refund due.");
    $("refund-list").replaceChildren(...orders.map((order) => {
        const row = el("tr");
        const button = makeButton("Inspect & Override Refund", "btn btn-primary btn-sm",
            "Inspect and override refund for " + order.order_number, () => inspect(order, button));
        [["Order", order.order_number], ["Buyer", displayName(order.buyer)], ["Artist", displayName(order.artist)],
            ["Total", formatPrice(order.total)], ["Action", button]].forEach(([label, value]) => {
            const cell = el("td");
            cell.dataset.label = label;
            cell.append(value);
            row.appendChild(cell);
        });
        return row;
    }));
}

// ---------- Tabs and start ----------
function selectTab(name) {
    ["logs", "refunds"].forEach((key) => {
        const active = key === name;
        const tab = $("tab-" + key);
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
        tab.className = "btn " + (active ? "btn-primary" : "btn-secondary");
        $("panel-" + key).hidden = !active;
    });
}

async function init() {
    const profile = await setupPage([ROLES.SUPER_ADMIN], ROUTES.adminAuditLogs);
    if (!profile) return;
    $("back-link").href = ROUTES.adminDashboard;

    ["logs", "refunds"].forEach((key) => {
        $("tab-" + key).addEventListener("click", () => selectTab(key));
        $("tab-" + key).addEventListener("keydown", (event) => {
            if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
            const other = key === "logs" ? "refunds" : "logs";
            selectTab(other);
            $("tab-" + other).focus();
        });
    });
    selectTab("logs");

    table = createTable({
        noun: "entry",
        emptyText: "No entries match.",
        columns: [
            { label: "Timestamp", cell: (log) => formatDateTime(log.created_at) },
            { label: "Admin name", cell: actorName },
            { label: "Action type", cell: (log) => actionLabel(log.action_type) },
            { label: "Target record", cell: target },
            { label: "Details", cell: detailsCell },
        ],
    });
    ACTIONS.forEach((value) => $("f-action").add(new Option(actionLabel(value), value)));

    const form = $("log-filters");
    const restart = () => { page = 1; loadLogs(); };
    form.addEventListener("submit", (event) => event.preventDefault());
    form.addEventListener("change", restart);
    form.addEventListener("reset", () => setTimeout(restart));
    $("prev-page").addEventListener("click", () => { page--; loadLogs(); });
    $("next-page").addEventListener("click", () => { page++; loadLogs(); });
    $("export-button").addEventListener("click", exportCsv);

    loadLogs();
    loadRefunds();
    const { admins } = await listAdminAccounts();
    admins.forEach((admin) => $("f-actor").add(new Option(displayName(admin), admin.id)));
}

init();