// ============================================================
// Splash loading screen (logo-light.svg). Loaded as a plain (non-module) script in <head> of
// every page, so it shows the logo right away, before the page scripts and login check finish.
//
// 1) Automatic splash: appears ONCE per visit (the first page opened in this tab). It goes away
//    when the page content (#main) is shown, or when the page has loaded (login, register...).
//
// 2) window.SarihayaSplash, for the login / register pages:
//      show(message)  puts the splash on screen right now and keeps it until the browser
//                     moves to the next page (no more plain white screen after logging in)
//      hide()         removes it again (for example when the login turns out not to work)
//      rearm()        lets the NEXT page show the splash again
// ============================================================
(function () {
    var KEY = "sarihaya-splash-seen";
    var root = document.documentElement;
    var logoUrl = new URL(
        "../../assets/images/logo-light.svg",
        (document.currentScript && document.currentScript.src) || location.href
    ).href;

    function build() {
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
        return loader;
    }

    function removeNow(loader) {
        if (loader && loader.parentNode) loader.parentNode.removeChild(loader);
    }

    // ---------- API for the login / register pages ----------
    var sticky = null;

    window.SarihayaSplash = {
        show: function (message) {
            if (sticky) return;
            var old = root.querySelector(".sh-loader");
            removeNow(old);
            sticky = build();
            sticky.classList.add("is-sticky");
            if (message) sticky.querySelector(".sh-loader__text").textContent = message;
        },
        hide: function () {
            if (!sticky) return;
            var loader = sticky;
            sticky = null;
            loader.classList.add("is-done");
            root.classList.remove("sh-loading");
            window.setTimeout(function () { removeNow(loader); }, 400);
        },
        rearm: function () {
            try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
        },
    };

    // Back button (page restored from cache): never leave a splash stuck on screen.
    window.addEventListener("pageshow", function (e) {
        if (!e.persisted) return;
        sticky = null;
        root.classList.remove("sh-loading");
        var all = root.querySelectorAll(".sh-loader");
        for (var i = 0; i < all.length; i++) removeNow(all[i]);
    });

    // ---------- Automatic splash: first page of the visit only ----------
    try {
        if (sessionStorage.getItem(KEY)) return;
        sessionStorage.setItem(KEY, "1");
    } catch (e) { /* storage blocked: show the splash anyway */ }

    var loader = build();
    var finished = false;
    var slowTimer = 0;
    var observer = null;

    function finish() {
        if (finished) return;
        finished = true;
        window.clearTimeout(slowTimer);
        if (observer) observer.disconnect();
        if (loader.classList.contains("is-sticky") || sticky) return; // taken over by show()
        loader.classList.add("is-done");
        root.classList.remove("sh-loading");
        window.setTimeout(function () { removeNow(loader); }, 400);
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
        if (finished || sticky) return;
        var text = loader.querySelector(".sh-loader__text");
        if (text) text.innerHTML = 'Still loading… <a href="" style="color:#ffc21a" onclick="location.reload();return false;">Reload</a>';
    }, 10000);
})();

// ============================================================
// Page transition (leaving): when a link to another page of this site is clicked, the current
// page fades out first and then the browser goes to the next page, which fades in (loader.css).
// ============================================================
(function () {
    var DELAY = 220; // ms, same as the fade-out time in loader.css
    var root = document.documentElement;

    document.addEventListener("click", function (e) {
        if (e.defaultPrevented || e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab / window

        var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
        if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
        if (a.hasAttribute("data-no-transition")) return;

        var url;
        try { url = new URL(a.href, location.href); } catch (err) { return; }
        if (url.origin !== location.origin) return;                       // other website
        if (url.protocol !== "http:" && url.protocol !== "https:") return; // mailto:, tel:...
        if (url.pathname === location.pathname && url.search === location.search) return; // same page / #anchor
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            DELAY = 150;
        }

        e.preventDefault();
        root.classList.add("sh-leaving");
        window.setTimeout(function () { location.href = url.href; }, DELAY);
    });

    // Back/forward button: never come back to a page that is still faded out
    window.addEventListener("pageshow", function () { root.classList.remove("sh-leaving"); });
})();