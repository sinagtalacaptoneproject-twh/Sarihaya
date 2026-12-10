// ============================================================
// "Use my current location": the person's OWN location, once, only when they press the button.
// 1. The browser asks the person for permission and gives us the coordinates.
// 2. The coordinates are sent to OpenStreetMap's Nominatim service to find the street address.
// Nothing is stored: the address is only used to fill in the form the person is looking at.
// ============================================================

// Resolves with { latitude, longitude, accuracy (metres) } or rejects with { code }.
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject({ code: "UNSUPPORTED" });
    if (window.isSecureContext === false) return reject({ code: "INSECURE" });
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      }),
      (error) => reject({ code: error.code === 1 ? "DENIED" : error.code === 3 ? "TIMEOUT" : "UNAVAILABLE" }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

// Finds the address at a point. Resolves with
// { countryCode, street, barangay, city, provinceCandidates, postcode } (any of them can be "").
export async function reverseGeocode(latitude, longitude) {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("zoom", "18");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", "en");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let body;
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal });
    if (!response.ok) throw { code: "LOOKUP_FAILED" };
    body = await response.json();
  } catch (error) {
    throw error && error.code ? error : { code: "LOOKUP_FAILED" };
  } finally {
    clearTimeout(timer);
  }
  if (!body || body.error || !body.address) throw { code: "NO_ADDRESS" };

  const a = body.address;
  const barangayName = a.suburb || a.neighbourhood || a.quarter || a.village || a.hamlet || a.city_district || "";
  return {
    countryCode: String(a.country_code || "").toLowerCase(),
    street: [a.house_number, a.road].filter(Boolean).join(" "),
    barangay: barangayName ? "Brgy. " + barangayName.replace(/^(barangay|brgy\.?)\s*/i, "") : "",
    city: String(a.city || a.town || a.municipality || "").replace(/^City of /i, ""),
    provinceCandidates: [a.province, a.county, a.state_district, a.state, a.region].filter(Boolean),
    postcode: String(a.postcode || "").trim(),
  };
}

// A message for each thing that can go wrong, in plain words.
export function describeLocationProblem(error) {
  const code = error && error.code;
  const messages = {
    UNSUPPORTED: "This browser cannot share its location. Please type your address.",
    INSECURE: "Location only works on a secure (https) page. Please type your address.",
    DENIED: "Location access is blocked. Allow it for this site in your browser settings, or type your address.",
    TIMEOUT: "Finding your location took too long. Please try again, or type your address.",
    UNAVAILABLE: "We could not find your location. Please try again, or type your address.",
    LOOKUP_FAILED: "We found you, but could not look up the address right now. Please type it in.",
    NO_ADDRESS: "We could not find an address at your location. Please type it in.",
    OUTSIDE_PH: "Your location looks like it is outside the Philippines. Please type your delivery address.",
  };
  return messages[code] || "Something went wrong while finding your location. Please type your address.";
}
