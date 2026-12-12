// Admin: newsletter subscribers (search, count, export).
import { setupPage } from "../components/pageSetup.js";
import { createTable } from "../components/adminTable.js";
import { supabase } from "../supabase/supabaseClient.js";
import { downloadCsv } from "../utils/csv.js";
import { formatDateTime } from "../utils/formatters.js";
import { ADMIN_ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
let all = [];
let table;

const matches = () => all.filter((row) => row.email.includes($("search").value.trim().toLowerCase()));

async function load() {
    for (;;) {
        const { data, error } = await supabase.from("newsletter_subscribers").select("id, email, created_at")
            .order("created_at", { ascending: false }).order("id").range(all.length, all.length + 999);
        if (error) {
            console.error("Could not load subscribers:", error.message);
            all = [];
            return "Couldn’t load subscribers. Has database/newsletter.sql been run?";
        }
        if (!data.length) return "";
        all.push(...data);
    }
}

async function init() {
    if (!await setupPage(ADMIN_ROLES, ROUTES.adminNewsletter)) return;
    $("back-link").href = ROUTES.adminDashboard;
    table = createTable({
        noun: "subscriber",
        emptyText: "No subscribers found.",
        columns: [
            { label: "Email", cell: (row) => row.email },
            { label: "Subscribed", cell: (row) => formatDateTime(row.created_at) },
        ],
    });
    const error = await load();
    $("page-error").textContent = error;
    table.show(all);
    if (error) $("list-status").textContent = "";
    $("search").addEventListener("input", () => table.show(matches()));
    $("export-button").disabled = Boolean(error);
    // Exports what the search currently shows (everyone when the box is empty)
    $("export-button").addEventListener("click", () => downloadCsv("subscribers",
        [["Email", "Subscribed"], ...matches().map((row) => [row.email, row.created_at])]));
}

init();