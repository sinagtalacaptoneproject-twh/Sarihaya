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
        "../../assets/images/logo.svg",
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
// Speed-ups for moving between pages (every page loads this file in <head>).
//
// This is a multi-page site, so each click is a real page load. Instead of hiding that behind a
// fade (which only made every click feel slower), we make the next page load faster:
//   1) connect early to the services every page needs (Supabase library, fonts, database)
//   2) start the fonts and the Supabase library downloading immediately, not after the scripts run
//   3) prefetch a page as soon as the visitor hovers / presses a link to it, so by the time the
//      click finishes the page is usually already in the browser (Chrome / Edge; other browsers
//      simply ignore this)
// The browser keeps the old page on screen until the new one is ready, so there is no white flash.
// ============================================================
(function () {
    var head = document.head || document.documentElement;

    function add(tag, attrs) {
        var el = document.createElement(tag);
        for (var k in attrs) el.setAttribute(k, attrs[k]);
        head.appendChild(el);
        return el;
    }

    // 1) early connections
    add("link", { rel: "preconnect", href: "https://cdn.jsdelivr.net", crossorigin: "" });
    add("link", { rel: "preconnect", href: "https://xxswgapxbbzmyqensiks.supabase.co", crossorigin: "" });
    add("link", { rel: "preconnect", href: "https://fonts.googleapis.com" });
    add("link", { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" });

    // 2) fonts (same id as siteHeader.js uses, so it does not add them a second time)
    if (!document.getElementById("site-fonts")) {
        add("link", {
            id: "site-fonts",
            rel: "stylesheet",
            href: "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Poppins:wght@400;500;600;700;800&display=swap"
        });
    }
    // Keep this URL the same as the one in js/supabase/supabaseClient.js
    add("link", { rel: "modulepreload", href: "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm", crossorigin: "" });

    // 3) prefetch on hover / touch for links to other pages of this site
    try {
        if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports("speculationrules")) {
            var rules = document.createElement("script");
            rules.type = "speculationrules";
            rules.textContent = JSON.stringify({
                prefetch: [{
                    where: {
                        and: [
                            { href_matches: "/*" },
                            { not: { selector_matches: "[download], [target=_blank], [data-no-prefetch]" } }
                        ]
                    },
                    eagerness: "moderate"
                }]
            });
            head.appendChild(rules);
        }
    } catch (e) { /* not supported: pages just load normally */ }
})();
