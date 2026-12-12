// Downloads rows (arrays of values) as a CSV file. Values are quoted and spreadsheet formulas defused.
export function downloadCsv(name, rows) {
    const cell = (value) => {
        let text = String(value ?? "");
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
    };
    const csv = "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = name + "-" + new Date().toLocaleDateString("en-CA") + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}