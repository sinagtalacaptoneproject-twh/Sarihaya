// ============================================================
// Display preferences saved on this device (text size).
// Importing this file applies the saved text size automatically,
// so every page that imports it (directly or through pageSetup.js) follows the user's choice.
// ============================================================
const STORAGE_KEY = "sarihaya:text-size";

// Available sizes: the value is the percentage applied to the page's base font size.
export const TEXT_SIZES = [
  { value: "xsmall", label: "Extra small", percent: "60%" },
  { value: "small", label: "Small", percent: "80%" },
  { value: "normal", label: "Normal", percent: "100%" },
  { value: "large", label: "Large", percent: "125%" },
  { value: "xlarge", label: "Extra large", percent: "150%" },
];

// The saved text size ("normal" if none is saved or storage is unavailable).
export function getTextSize() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return TEXT_SIZES.some((size) => size.value === saved) ? saved : "normal";
  } catch (error) {
    return "normal";
  }
}

// Make the whole page bigger or smaller (works with rem-based CSS).
export function applyTextSize(value) {
  const match = TEXT_SIZES.find((size) => size.value === value) || TEXT_SIZES[0];
  document.documentElement.style.fontSize = match.percent;
}

// Apply and remember a text size on this device.
export function saveTextSize(value) {
  applyTextSize(value);
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch (error) {
    console.error("Could not save text size:", error);
  }
}

// Apply the saved size as soon as this file loads.
applyTextSize(getTextSize());
