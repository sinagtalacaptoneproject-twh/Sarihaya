// ============================================================
// Page loading screen. Loaded as a plain (non-module) script in <head> of every page, so it
// shows the logo right away, before the page scripts and the login check have finished.
// It only appears ONCE per visit (the first page the person opens in this tab); after that,
// moving between pages shows no splash. Closing the tab/browser and coming back shows it again.
// It goes away by itself when the page content (#main) is shown, or when the page finishes
// loading on pages that never hide #main (login, register...).
// ============================================================
(function () {
    var root = document.documentElement;
    if (root.querySelector(".sh-loader")) return;

    // Already shown during this visit? Then do nothing.
    try {
        if (sessionStorage.getItem("sarihaya-splash-seen")) return;
        sessionStorage.setItem("sarihaya-splash-seen", "1");
    } catch (e) { /* storage blocked: show the splash anyway */ }

    var scriptSrc = document.currentScript && document.currentScript.src;
    var logoUrl = new URL("../../assets/images/logo-light.svg", scriptSrc || location.href).href;

    var loader = document.createElement("div");
    loader.className = "sh-loader";
    loader.setAttribute("role", "status");
    loader.setAttribute("aria-live", "polite");
    loader.innerHTML =
        '<img class="sh-loader__logo" alt="Sarihaya" decoding="async" fetchpriority="high" src="' + logoUrl + '" />' +
        '<div class="sh-loader__bar" aria-hidden="true"></div>' +
        '<p class="sh-loader__text"><span class="visually-hidden">Loading…</span></p>';

    root.classList.add("sh-loading");
    root.appendChild(loader);

    var finished = false;
    var slowTimer = 0;
    var observer = null;

    function finish() {
        if (finished) return;
        finished = true;
        window.clearTimeout(slowTimer);
        if (observer) observer.disconnect();
        loader.classList.add("is-done");
        root.classList.remove("sh-loading");
        window.setTimeout(function () { if (loader.parentNode) loader.parentNode.removeChild(loader); }, 400);
    }

    function check() {
        var main = document.getElementById("main");
        if (main && !main.hidden) finish();
    }

    // Pages that hide #main until the login check is done: wait for it to be shown.
    observer = new MutationObserver(check);
    observer.observe(root, { attributes: true, attributeFilter: ["hidden"], subtree: true });

    document.addEventListener("DOMContentLoaded", function () {
        var main = document.getElementById("main");
        if (!main) return window.addEventListener("load", finish);
        if (!main.hidden) window.addEventListener("load", finish); // login/register pages
        check();
    });

    // Slow connection: tell the person it is still working and offer a reload.
    slowTimer = window.setTimeout(function () {
        if (finished) return;
        var text = loader.querySelector(".sh-loader__text");
        if (text) text.innerHTML = 'Still loading… <a href="" style="color:#ffc21a" onclick="location.reload();return false;">Reload</a>';
    }, 10000);

    // Coming back with the Back button (page restored from cache): never leave the screen stuck.
    window.addEventListener("pageshow", function (e) { if (e.persisted) finish(); });
})();