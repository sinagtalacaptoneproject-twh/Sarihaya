// ============================================================
// Banner carousel (Shopee style) for the logged-in Home page.
//   - moves by itself every few seconds (loops forever, no jump at the end)
//   - arrows (left / right), dots and a Pause / Play button
//   - pauses while the mouse is over it, while a keyboard user is inside it, or while the tab is hidden
//   - phones and tablets: swipe left / right
//   - people who asked their device for reduced motion: it starts paused and does not slide
//
// A slide is { image, href, alt }. Leave "image" empty and the slide shows "Banner not available".
// textContent / properties are used everywhere, so slide text can never inject HTML.
// ============================================================

const ARROW_LEFT =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
const ARROW_RIGHT =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
const PAUSE_ICON =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const PLAY_ICON =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
const IMAGE_ICON =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>';

function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Only web addresses and site paths are allowed as a banner link or picture.
function isSafeUrl(value) {
    if (!value || typeof value !== "string") return false;
    try {
        const url = new URL(value, window.location.href);
        return url.protocol === "https:" || url.protocol === "http:";
    } catch (error) {
        return false;
    }
}

// The inside of one banner: the picture (inside a link when it has one) or the "not available" box.
// Used by the carousel slides and by the small banners next to it.
export function createBannerContent(slide, { placeholder = "Banner not available", tone = 0, eager = false } = {}) {
    const data = slide || {};
    const hasImage = isSafeUrl(data.image);

    if (!hasImage) {
        const box = el("div", "bh-ph bh-ph--tone" + (tone % 3));
        const icon = el("span", "bh-ph-icon");
        icon.innerHTML = IMAGE_ICON;
        icon.setAttribute("aria-hidden", "true");
        box.append(icon, el("span", "bh-ph-text", placeholder));
        return box;
    }

    const image = document.createElement("img");
    image.className = "bh-banner-img";
    image.src = data.image;
    image.alt = data.alt || "";
    image.loading = eager ? "eager" : "lazy";
    image.decoding = "async";
    image.draggable = false;

    if (isSafeUrl(data.href)) {
        const link = el("a", "bh-banner-link");
        link.href = data.href;
        link.appendChild(image);
        return link;
    }
    const frame = el("div", "bh-banner-link");
    frame.appendChild(image);
    return frame;
}

// slides: [{ image, href, alt }, ...]. options: { interval (ms), label, placeholder }.
export function createBannerCarousel(slides, { interval = 5000, label = "Featured banners", placeholder = "Banner not available" } = {}) {
    const list = Array.isArray(slides) && slides.length > 0 ? slides : [{}];
    const count = list.length;
    const looping = count > 1;

    const root = el("div", "bh-carousel");
    root.setAttribute("role", "region");
    root.setAttribute("aria-roledescription", "carousel");
    root.setAttribute("aria-label", label);

    const viewport = el("div", "bh-viewport");
    const track = el("div", "bh-track");
    viewport.appendChild(track);

    // Real slides, with a copy of the last one in front and of the first one behind, so the loop is seamless.
    const slideNodes = [];
    function buildSlide(slide, index, isClone) {
        const node = el("div", "bh-slide");
        node.setAttribute("role", "group");
        node.setAttribute("aria-roledescription", "slide");
        node.setAttribute("aria-label", index + 1 + " of " + count);
        node.appendChild(createBannerContent(slide, { placeholder, tone: index, eager: index === 0 && !isClone }));
        if (isClone) {
            node.setAttribute("aria-hidden", "true");
            node.inert = true;
        }
        return node;
    }

    if (looping) track.appendChild(buildSlide(list[count - 1], count - 1, true));
    list.forEach((slide, index) => {
        const node = buildSlide(slide, index, false);
        slideNodes.push(node);
        track.appendChild(node);
    });
    if (looping) track.appendChild(buildSlide(list[0], 0, true));

    root.appendChild(viewport);

    let position = looping ? 1 : 0; // place in the track (0 and count + 1 are the copies)
    let dots = [];
    let pauseButton = null;

    function currentIndex() {
        if (position === 0) return count - 1;
        if (position === count + 1) return 0;
        return position - 1;
    }

    function paint(animate) {
        track.style.transition = animate ? "" : "none";
        track.style.transform = "translateX(" + -position * 100 + "%)";
        const active = currentIndex();
        slideNodes.forEach((node, index) => { node.inert = index !== active; });
        dots.forEach((dot, index) => {
            dot.classList.toggle("is-active", index === active);
            if (index === active) dot.setAttribute("aria-current", "true");
            else dot.removeAttribute("aria-current");
        });
    }

    // After sliding onto a copy, jump (without animation) to the real slide it looks like.
    function settle() {
        if (position === 0) position = count;
        else if (position === count + 1) position = 1;
        else return;
        paint(false);
        void track.offsetWidth; // apply the jump before the next slide animation starts
    }

    function move(step) {
        if (!looping) return;
        settle();
        position += step;
        paint(true);
        if (prefersReducedMotion()) settle(); // no animation means no "transitionend"
        restartTimer();
    }

    function goTo(index) {
        if (!looping) return;
        settle();
        position = index + 1;
        paint(true);
        restartTimer();
    }

    track.addEventListener("transitionend", (event) => {
        if (event.target === track) settle();
    });

    // ----- Automatic movement -----
    let timer = null;
    let userPaused = prefersReducedMotion();
    let hovering = false;
    let keyboardInside = false;

    function shouldRun() {
        return looping && !userPaused && !hovering && !keyboardInside && !document.hidden;
    }

    function restartTimer() {
        window.clearInterval(timer);
        timer = null;
        if (shouldRun()) timer = window.setInterval(() => move(1), interval);
        // Screen readers are told about slide changes only while nothing is rotating by itself
        viewport.setAttribute("aria-live", userPaused ? "polite" : "off");
    }

    // ----- Arrows, dots, pause -----
    if (looping) {
        const previous = el("button", "bh-arrow bh-arrow--prev");
        previous.type = "button";
        previous.setAttribute("aria-label", "Previous banner");
        previous.innerHTML = ARROW_LEFT;
        previous.addEventListener("click", () => move(-1));

        const next = el("button", "bh-arrow bh-arrow--next");
        next.type = "button";
        next.setAttribute("aria-label", "Next banner");
        next.innerHTML = ARROW_RIGHT;
        next.addEventListener("click", () => move(1));

        const controls = el("div", "bh-controls");

        pauseButton = el("button", "bh-pause");
        pauseButton.type = "button";
        const paintPause = () => {
            pauseButton.innerHTML = userPaused ? PLAY_ICON : PAUSE_ICON;
            pauseButton.setAttribute("aria-label", userPaused ? "Play banner rotation" : "Pause banner rotation");
        };
        paintPause();
        pauseButton.addEventListener("click", () => {
            userPaused = !userPaused;
            paintPause();
            restartTimer();
        });
        controls.appendChild(pauseButton);

        const dotList = el("div", "bh-dots");
        list.forEach((slide, index) => {
            const dot = el("button", "bh-dot");
            dot.type = "button";
            dot.setAttribute("aria-label", "Go to banner " + (index + 1));
            dot.addEventListener("click", () => goTo(index));
            dots.push(dot);
            dotList.appendChild(dot);
        });
        controls.appendChild(dotList);

        root.append(previous, next, controls);

        // Pause under the mouse (mouse only: a finger leaves no "hover")
        root.addEventListener("pointerenter", (event) => {
            if (event.pointerType === "mouse") { hovering = true; restartTimer(); }
        });
        root.addEventListener("pointerleave", (event) => {
            if (event.pointerType === "mouse") { hovering = false; restartTimer(); }
        });

        // Pause for keyboard users only (a mouse click on an arrow must not stop the rotation for good)
        root.addEventListener("focusin", (event) => {
            if (event.target.matches(":focus-visible")) { keyboardInside = true; restartTimer(); }
        });
        root.addEventListener("focusout", () => {
            if (keyboardInside) { keyboardInside = false; restartTimer(); }
        });

        // Swipe on touch screens
        let startX = null;
        let startY = null;
        viewport.addEventListener("pointerdown", (event) => {
            if (event.pointerType === "mouse") return;
            startX = event.clientX;
            startY = event.clientY;
        });
        viewport.addEventListener("pointerup", (event) => {
            if (startX === null) return;
            const dx = event.clientX - startX;
            const dy = event.clientY - startY;
            startX = null;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
        });
        viewport.addEventListener("pointercancel", () => { startX = null; });

        document.addEventListener("visibilitychange", restartTimer);
    }

    paint(false);
    restartTimer();
    return root;
}