# Sarihaya: feature notes from the Midterm Prototype document

Source: "Martinez_JohnMichael_MAD_Midterm_Prototype.pdf". Only the FEATURES were taken from it.
Its visual design (mobile layout, colors, fonts, splash/onboarding screens) was not followed.

Status: DONE = built, PARTLY = built in a simpler form, NOT YET = still to build.

## Priority tasks (document section 1.4)

| # | Task | Status | Notes |
|---|------|--------|-------|
| 1 | Discover and search artwork (browse, categories, search, filter by style, product type, price range) | DONE | Shop page: search, category, price range, "open for commissions", sort. Tags are searchable. |
| 2 | Artist profiles and portfolios (biography, journey, portfolio, products, commission availability) | DONE | Portfolio page with Artworks and Story tabs, commission badge. |
| 3 | Product details and cart (images, description, price, stock) | DONE | Gallery of up to 6 pictures, specifications, tags, stock, cart. |
| 4 | Commission request (concept, style, budget, deadline, instructions, reference images; artist accepts or declines) | DONE | Customer gets a message in Messages when the artist answers. |
| 5 | Purchase and order tracking (review items, order info, confirm, confirmation, progress statuses) | DONE | Checkout, order placed page, My Orders, tracking, and reviews after delivery. |

## Screens and features (document section III)

| Area | Feature | Status |
|------|---------|--------|
| Landing | Login, sign up | DONE |
| Landing | Onboarding screens, splash | SKIPPED (not needed for the website) |
| Landing | Artist registration with admin review | DONE (apply from Profile, admin approves) |
| Landing | Social login (Google, Facebook, Apple) | NOT YET |
| Home | Hero, categories, featured creations, featured artists | DONE |
| Home | About page | DONE (replace the placeholder text) |
| Home | Discover page with filters | DONE (the Shop page) |
| Artist | Artist catalog | DONE |
| Artist | Studio/Shop, Gallery/Portfolio, Stories | DONE (Shop, Gallery, Story and Reviews tabs; the Story tab has the journey, inspirations, achievements, links and commission details) |
| Artist | Commission request | DONE |
| Shop | Product catalog, sort (newest, price) | DONE |
| Shop | Sort: newest, top rated, best selling, price | DONE ("recommended" and "featured" are replaced by top rated and best selling) |
| Shop | Product card with tags, gallery, specifications | DONE |
| Shop | Ratings shown on product cards, artwork pages and artist portfolios | DONE |
| Shop | Cart | DONE |
| Shop | Chat with the artist | DONE |
| Order | Checkout (delivery address, payment method, order summary) | DONE |
| Order | Order placed confirmation, "contact seller" | DONE |
| Order | Order tracking with progress steps | DONE |
| Order | Order received | DONE ("I received my order") |
| Order | Review and rating (stars, written review, artist reply) | DONE |
| Order | Online payment | NOT YET (see below) |
| Profile | Customer profile (photo, details) | DONE |
| Profile | "My purchases" summary on the profile | PARTLY (My Orders page) |
| Profile | Settings (account, password, notifications, privacy, text size, language) | PARTLY (name, photo, text size, privacy, Help Center; notifications and language NOT YET) |
| Help | Help chatbot (Home page Help button and Profile > Help Center) | DONE (rule-based, answers live in the database; see below) |
| Profile | Artist dashboard (orders, products, commission requests, rating) | PARTLY (stock alerts, counts, orders, commissions, reviews; a sales chart is NOT YET) |

## Decisions and limits to remember

* Payment: no payment company is connected. Customers choose "cash on delivery" or "direct payment to the
  artist". The artist marks the order as paid. Online payment (for example GCash or cards through PayMongo
  or Xendit) needs a server-side secret key and webhooks, so it should be added with a Supabase Edge Function.
* Orders are split by artist: each artist ships their own items, so one checkout can create several orders.
* Orders keep history: artworks and accounts that have orders cannot be deleted. Unpublish an artwork instead.
* Shipping: each artist sets one flat shipping fee per order in their public profile (0 = free).
* Uploads: pictures are checked and re-saved in the browser, and the database and storage enforce the rules.
  See database/README.md for the security notes.

## Reviews

* Only the customer who bought an item can review it, and only after the order is delivered ("verified purchase").
  One review per purchased item. The customer can edit or delete their review.
* Reviewers show as first name + last initial. The artist can post one public reply per review.
* Admins can remove a review from the database if it breaks the rules (there is no admin screen for this yet).
* Not built: reporting a review, photos in reviews.

## Speed with a large catalog

* Lists load 12 items at a time ("Show more"). Filtering, sorting and searching are done by the database.
* Lists ask only for the columns a card needs, and use a small preview picture (about 480 px) instead of the
  full picture. Pictures uploaded before previews existed use the full picture until they are re-uploaded
  (or turn on USE_IMAGE_TRANSFORMS in js/config/constants.js if your Supabase plan includes image resizing).
* Pictures are cached by the browser for a year (their names never change).
* Search waits until typing stops, and a slow old answer can never replace a newer one.
* The database has indexes for the Shop filters and sorts, and a prepared search column.
* Off-screen cards are not drawn until needed.

## Help chatbot
* No AI. Every answer is a row in `chatbot_rules` (database/chatbot.sql). The browser matches the typed words
  against each rule's keywords (js/utils/chatMatcher.js): whole words and phrases, wildcards like `track*`, one typing
  mistake allowed in longer words, exclude words, and a visitor / buyer / artist audience per rule.
* Where it appears: a floating Help button on the Home page, and the Help Center row on the Profile page
  (profile.html#help opens it directly).
* Topic buttons and follow-up buttons make it usable without typing. Some answers add a live line for the logged in
  person (order counts, seller application status).
* Questions it cannot answer are saved without any name in `chatbot_unanswered` for admins to read.
* Not built: an admin screen for editing answers (use the Supabase Table Editor for now).
