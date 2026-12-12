// Admin: date-bounded sales and activity report with read-only order monitoring.
import { setupPage } from "../components/pageSetup.js";
import { createTable } from "../components/adminTable.js";
import { createMeta } from "../components/adminList.js";
import { supabase } from "../supabase/supabaseClient.js";
import { downloadCsv } from "../utils/csv.js";
import { formatDateTime, formatPrice } from "../utils/formatters.js";
import { ADMIN_ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
let orders = [];
let table;

const counts = (group) => Object.entries(group || {}).map(([name, total]) => name + ": " + total).join(", ") || "None";

async function runReport(event) {
    event?.preventDefault();
    const from = $("from").value;
    const to = $("to").value;
    if (!from || !to || from > to) {
        $("page-error").textContent = "Choose a start date that is on or before the end date.";
        return;
    }
    $("page-error").textContent = "";
    $("export-button").disabled = true;
    $("list-status").textContent = "Loading...";
    const { data, error } = await supabase.rpc("admin_sales_report", { date_from: from, date_to: to });
    if (error) {
        console.error("Report failed:", error.message);
        $("page-error").textContent = "Couldn’t run the report. Has database/admin_reports.sql been run?";
    }
    orders = data?.orders || [];
    table.show(orders);
    const summary = data ? createMeta([
        ["Orders", data.order_count],
        ["Order value", formatPrice(data.order_value)],
        ["Paid", formatPrice(data.paid_value)],
        ["Orders by status", counts(data.order_status), { wide: true }],
        ["Commission requests by status", counts(data.commission_status), { wide: true }],
    ]) : null;
    $("summary").replaceChildren(...(summary ? summary.children : []));
    if (data && data.order_count > orders.length) {
        $("list-status").textContent += " The list holds the newest " + orders.length + " of " + data.order_count + " orders.";
    }
    $("export-button").disabled = !orders.length;
}

async function init() {
    if (!await setupPage(ADMIN_ROLES, ROUTES.adminReports)) return;
    $("back-link").href = ROUTES.adminDashboard;
    table = createTable({
        noun: "order",
        emptyText: "No orders in this period.",
        columns: [
            { label: "Order", cell: (o) => o.order_number },
            { label: "Placed", cell: (o) => formatDateTime(o.placed_at) },
            { label: "Buyer", cell: (o) => o.buyer },
            { label: "Artist", cell: (o) => o.artist },
            { label: "Status", cell: (o) => o.status },
            { label: "Payment", cell: (o) => o.payment_method.replace("_", " ") + ", " + o.payment_status.replace("_", " ") },
            { label: "Total", cell: (o) => formatPrice(o.total) },
        ],
    });
    const today = new Date();
    $("to").value = today.toLocaleDateString("en-CA");
    $("from").value = new Date(today.getFullYear(), today.getMonth(), 1).toLocaleDateString("en-CA");
    $("range-form").addEventListener("submit", runReport);
    $("export-button").addEventListener("click", () => downloadCsv("sales-report", [
        ["Order", "Placed", "Buyer", "Artist", "Status", "Payment method", "Payment status", "Total"],
        ...orders.map((o) => [o.order_number, o.placed_at, o.buyer, o.artist, o.status, o.payment_method, o.payment_status, o.total]),
    ]));
    runReport();
}

init();