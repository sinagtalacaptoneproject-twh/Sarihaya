// ============================================================
// Philippine address data used by checkout.
// The 82 provinces (as of 2023, including the two Maguindanao provinces) plus Metro Manila (NCR),
// which is not a province but is how people write it in an address.
// ============================================================

export const METRO_MANILA = "Metro Manila";

const LUZON = [
  "Abra", "Albay", "Apayao", "Aurora", "Bataan", "Batanes", "Batangas", "Benguet", "Bulacan", "Cagayan",
  "Camarines Norte", "Camarines Sur", "Catanduanes", "Cavite", "Ifugao", "Ilocos Norte", "Ilocos Sur",
  "Isabela", "Kalinga", "La Union", "Laguna", "Marinduque", "Masbate", "Mountain Province", "Nueva Ecija",
  "Nueva Vizcaya", "Occidental Mindoro", "Oriental Mindoro", "Palawan", "Pampanga", "Pangasinan", "Quezon",
  "Quirino", "Rizal", "Romblon", "Sorsogon", "Tarlac", "Zambales",
];

const VISAYAS = [
  "Aklan", "Antique", "Biliran", "Bohol", "Capiz", "Cebu", "Eastern Samar", "Guimaras", "Iloilo", "Leyte",
  "Negros Occidental", "Negros Oriental", "Northern Samar", "Samar", "Siquijor", "Southern Leyte",
];

export const MINDANAO = [
  "Agusan del Norte", "Agusan del Sur", "Basilan", "Bukidnon", "Camiguin", "Cotabato", "Davao de Oro",
  "Davao del Norte", "Davao del Sur", "Davao Occidental", "Davao Oriental", "Dinagat Islands",
  "Lanao del Norte", "Lanao del Sur", "Maguindanao del Norte", "Maguindanao del Sur", "Misamis Occidental",
  "Misamis Oriental", "Sarangani", "South Cotabato", "Sultan Kudarat", "Sulu", "Surigao del Norte",
  "Surigao del Sur", "Tawi-Tawi", "Zamboanga del Norte", "Zamboanga del Sur", "Zamboanga Sibugay",
];

// For the dropdown: [{ label, options: [{ value, label }] }]
export const PROVINCE_GROUPS = [
  { label: "National Capital Region (NCR)", options: [{ value: METRO_MANILA, label: "Metro Manila" }] },
  { label: "Luzon", options: LUZON.map((name) => ({ value: name, label: name })) },
  { label: "Visayas", options: VISAYAS.map((name) => ({ value: name, label: name })) },
  { label: "Mindanao", options: MINDANAO.map((name) => ({ value: name, label: name })) },
];

export const ALL_PROVINCES = [METRO_MANILA, ...LUZON, ...VISAYAS, ...MINDANAO];
