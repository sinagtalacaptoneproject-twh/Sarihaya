# **Sarihaya System Workflow**

Updated Architecture (5-Role Model: Guest / Visitor, Buyer, Seller, Admin & Super Admin) · Dec 12, 2026

# **Purpose and scope**

This document defines the operational architecture, user flows, database structures, and access policies governing the Sarihaya platform. Sarihaya is an inclusive web marketplace designed to empower Filipino artists with disabilities (Persons with Disabilities, or PWDs) to showcase and sell ready-made visual artworks, accept custom art commissions, and engage with collectors and buyers. Customers explore accessible portfolios, purchase items securely, communicate directly with artists, and commission custom works.

The platform operates across five defined role tiers: unauthenticated Guests / Visitors, authenticated Buyers (Customers), Verified PWD Sellers (Artists), Platform Admins, and the governing Super Admin. Every feature across the entire client-server surface is cataloged with an explicit master ID (ranging from F01 to SA05 in Section 2), creating a direct 1-to-1 map across user interfaces, browser scripts, PostgreSQL Row Level Security (RLS) rules, Edge Functions, and database triggers. Accessibility is natively embedded throughout every workflow, in accordance with the Philippine Magna Carta for Disabled Persons (RA 7277 / RA 9442\) and WCAG 2.1 Level AA standards.

# **1\. System overview**

The Sarihaya platform utilizes a modern decoupled client-server architecture built on standard web technologies, managed PostgreSQL infrastructure, edge compute runtimes, and compliant payment orchestration gateways.

| Part | What it does | Made of |
| :---- | :---- | :---- |
| Pages and scripts | Renders accessible client views, executes stateful interactions, applies accessibility modes, manages cart and chat polling, and enforces client-side role guards. | Semantic HTML5 in pages/, vanilla ES6+ scripts in js/ (pages, services, utils, components, auth, config), and design-token stylesheets in css/. |
| Supabase | Manages relational data, authenticates identities, isolates tenancy via Row Level Security (RLS), controls binary assets, and runs serverless compute hooks. | PostgreSQL 15 database, Auth engine (JWT), Storage buckets (public and encrypted private), and Deno-based Edge Functions (create-payment, payment-webhook, create-admin-account). |
| Payment provider | Orchestrates hosted payments for GCash, e-wallets, and credit/debit cards, securing customer financial credentials outside Sarihaya domain boundaries. | External PCI-DSS Level 1 compliant gateway (PayMongo or Xendit), invoked solely via serverless backend Edge Functions. |
| Login providers | Enables single-click authentication and passwordless identity verification for buyers and artists. | OAuth 2.0 integration (Google, Facebook, Apple) handled natively via Supabase Auth services. |

# **2\. Master feature list**

Platform features are indexed using standardized functional prefixes:

* F: Public and Guest / Visitor features accessible to unauthenticated Guests / Visitors (and all site traffic without logging in).  
* C: Authenticated Buyer (Customer) capabilities.  
* S: Shared features common across authenticated user roles (and local Accessibility Panel for Guests / Visitors).  
* A: Verified PWD Seller (Artist) management and creative storefront tools.  
* M: Platform Admin moderation, customer service, and verification operations.  
* SA: Super Admin platform governance, branding management, and elevated controls.

| ID | Feature | Pages and scripts | Database | WF |
| :---- | :---- | :---- | :---- | :---- |
| F01 | Register with email/password or Continue with Google, Facebook, Apple | auth/register.html, register.js | auth.users, profiles (trigger handle\_new\_user, role \= buyer) | 1 |
| F02 | Log in, log out, role landing redirect, forced initial password reset check for provisioned admins | auth/login.html, login.js, authGuard.js, pageSetup.js | profiles (role, suspended, must\_change\_password) | 1 |
| F03 | Request password recovery email and set new password | auth/forgot-password.html, reset-password.html | Supabase Auth recovery tokens | 1 |
| F04 | Browse Home page (hero banners, curated featured art, Meet the Makers) and About page | home.html, about.html, home.js, about.js | public\_artworks, public\_artist\_profiles, system\_settings | 2 |
| F05 | Discover and search artworks (faceted category, price, commission status, in stock, 12/page) | shop/products.html, products.js, siteHeader.js | public\_artworks (full-text search index, catalog.sql) | 2 |
| F06 | Browse artist directory and public portfolios (Portfolio, Products, Collection, Commissions tabs, Follow) | artists.html, artist-profile.html, artistProfile.js | public\_artist\_profiles, public\_artworks, public\_reviews, artist\_follows | 2 |
| F07 | View artwork detail (up to 6 images with alt text, specs, stock counter, reviews with photos) | shop/product-detail.html, productDetail.js | public\_artworks, public\_artwork\_images, public\_reviews | 2 |
| F08 | Subscribe to platform newsletter via universal footer module | footer in siteHeader.js / footer.js | newsletter\_subscribers via subscribe\_to\_newsletter | 2 |
|  |  |  |  |  |
|  |  |  |  |  |
|  |  |  |  |  |
|  |  |  |  |  |
| C01 | Shopping cart management: add ready-made art, adjust quantity (1-99), cross-device persistence, stock checks | shop/cart.html, cart.js, quickAdd.js | cart\_items, my\_cart, can\_cart\_artwork | 4 |
| C02 | Multi-artist checkout: saved delivery profile, payment options (COD, direct to artist, online gateway) | shop/checkout.html, order-confirmation.html, checkout.js | place\_order, orders, order\_items, conversations, user\_profiles | 4 |
| C03 | Track buyer orders (Pending, To Receive, Completed, Cancelled), cancel pending, confirm receipt | shop/orders.html, order-detail.html, myOrders.js, orderDetail.js | my\_orders, cancel\_my\_order, confirm\_order\_received | 4 |
| C04 | Review delivered items: 1-5 star ratings, written commentary, up to 3 photo attachments | order-detail.html, reviewParts.js | create\_review, update\_my\_review, reviews, bucket review-images | 5 |
| C05 | Submit custom commission request (specifications, budget, deadline, up to 5 reference files) | commissions/request.html, artist-profile.html, commissionRequest.js | commission\_requests, is\_commission\_open, bucket commission-references | 6 |
| C06 | Track commission milestones: view quotes, receive milestone updates with proofs, cancel before quote | commissions/my-requests.html, updates.html, commissionUpdates.js | my\_commission\_requests, commission\_update\_feed, bucket commission-updates | 6 |
| C07 | Submit PWD Artist Application (identity data, disability category, ID proof upload, 1-3 artwork samples) | seller/apply.html, sellerApply.js | seller\_applications, bucket seller-documents | 1 |
| C08 | Save artworks to wishlist (heart toggle) and follow artist profiles | discoverCard.js, productDetail.js, shop/favorites.html, favorites.js | favorites, artist\_follows, toggle\_favorite, toggle\_follow | 3 |
| C09 | Complete online payment via GCash or Credit/Debit card through secure payment gateway | checkout.js, payment-return.html, paymentReturn.js, Edge Functions | payments, orders.payment\_status, record\_payment, expire\_unpaid\_orders | 4 |
| C10 | Review artist commission quote: accept and route to checkout, or decline with feedback | commissions/my-requests.html, commissionQuote.js | commission\_requests, accept\_commission\_quote, reject\_commission\_quote | 6 |
| S01 | Direct platform messaging: contextual inbox, 1-on-1 chat, 8-second polling, unread badges | messages/inbox.html, chat.html, messages.js | conversations, messages, my\_conversations | 7 |
| S02 | User account profile: update personal info, upload avatar image, configure delivery address | profile.html, profile.js | profiles, user\_profiles, bucket user-avatars | 1, 8, 9, 10 |
| S03 | In-app notifications: unread counter, interactive notification center, custom event alerts | notifications.html, notifications.js, siteHeader.js | notifications, my\_notifications, mark\_notifications\_read | 3 |
| S04 | Universal Accessibility Panel: font scale (100-150%), high contrast, OpenDyslexic font, reduced motion | components/accessibilityPanel.js, preferences.js | user\_profiles.accessibility\_settings, localStorage (guests / visitors) | 11 |
| S05 | Help Center documentation, FAQ directory, and formal Accessibility Compliance Statement | help.html, accessibility.html, helpCenter.js | help\_articles, static semantic content | 11 |
| S06 | Report abusive or fraudulent reviews for platform admin investigation | product-detail.html, artist/reviews.html, reviewParts.js | review\_reports, report\_review | 5 |
| A01 | Artist operational dashboard: onboarding checklist, gross sales metrics, 6-month visual trends | artist/dashboard.html, artistDashboard.js | my\_orders, artworks, reviews, commission\_requests | 8 |
| A02 | Catalog artwork upload: multi-photo uploader (max 6), accessible alt text fields, pricing, inventory | artist/add-artwork.html, addArtwork.js | artworks, artwork\_images, bucket artwork-images | 8 |
| A03 | Catalog management: update details, publish/unpublish listings, soft-delete unsold inventory | artist/my-artworks.html, edit-artwork.html | artworks, artwork\_images, order\_items constraints | 8 |
| A04 | Public artist storefront setup: bio, personal story, commission status toggle, flat shipping rate | artist/profile.html, artistEditProfile.js | artist\_profiles | 8 |
| A05 | Artist order processing: verify payment receipts, pack, mark shipped with tracking, cancel orders | artist/orders.html, artistOrders.js | set\_order\_status, mark\_order\_paid, my\_orders | 4 |
| A06 | Commission pipeline triage: review incoming briefs, submit binding quote, or decline request | artist/commissions.html, artistCommissionInbox.js | respond\_to\_commission, messages (commission updates) | 6 |
| A07 | Commission execution: post progress updates with proof images, mark milestones complete | artist/commissions.html, commissions/updates.html | post\_commission\_update, cancel\_commission, commission\_updates | 6 |
| A08 | Customer review interactions: browse ratings, filter feedback, submit one official artist response | artist/reviews.html, artistReviews.js | reply\_to\_review, reviews | 5 |
| A09 | Financial earnings summary: view order breakdowns, inspect payout statuses, export CSV ledger | artist/earnings.html, artistEarnings.js | my\_earnings, orders, payments | 8 |
| M01 | Admin operations console: action items, pending seller applications, open review reports | admin/dashboard.html, adminDashboard.js | seller\_applications, review\_reports, profiles, artworks | 9 |
| M02 | PWD verification triage: inspect identity/PWD cards (signed 2-min URLs), approve or reject applications | admin/applications.html, adminApplications.js | approve\_seller\_application, reject\_seller\_application | 1 |
| M03 | User moderation: search global accounts, filter roles, suspend or reactivate (immutable to admins) | admin/manage-users.html, adminUsers.js | profiles.suspended, admin\_set\_user\_suspended | 9 |
| M04 | Catalog moderation: browse marketplace inventory, enforce takedowns (hide), restore as draft | admin/manage-artworks.html, adminArtworks.js | admin\_hide\_artwork, admin\_restore\_artwork | 9 |
| M05 | Review moderation: inspect reported feedback, purge abusive entries, clear false flags | admin/manage-reviews.html, adminReviews.js | reviews, review\_reports, admin\_resolve\_review\_report | 5, 9 |
| M06 | Newsletter management: search active subscriber roster, view subscription count, export CSV | admin/newsletter.html, adminNewsletter.js | newsletter\_subscribers, admin\_export\_subscribers | 9 |
| M07 | Platform analytics & order auditing: system sales aggregations, read-only order monitoring | admin/reports.html, adminReports.js | admin\_sales\_report, orders, payments, commission\_requests | 9 |
| SA01 | Admin provisioning & lifecycle: create admin accounts, issue temporary credentials, suspend admins | admin/manage-admins.html, adminManageAdmins.js | Edge Function create-admin-account, profiles, admin\_audit\_logs | 1, 10 |
| SA02 | System Branding & Logo CMS: upload navbar logos, light/dark brand variants, update About copy | admin/system-branding.html, systemBranding.js | system\_settings, bucket system-assets | 10 |
| SA03 | Homepage Curation CMS: set hero promotional banners, pick featured artworks and artist highlights | admin/homepage-curation.html, homepageCuration.js | system\_settings, featured\_curations | 10 |
| SA04 | Platform Taxonomy & Timers: manage artwork mediums, disability types, checkout/quote timeouts | admin/system-settings.html, systemSettings.js | system\_settings, system\_taxonomies | 10 |
| SA05 | System Audit Logs & Escalation Overrides: inspect admin actions, execute forced refund overrides | admin/audit-logs.html, adminAuditLogs.js | admin\_audit\_logs, super\_admin\_override\_refund, orders | 10 |

# **3\. Roles and access**

The Sarihaya security framework implements a hierarchical role architecture enforced concurrently through database Row Level Security policies and front-end route controllers.

| Role | How a person gets it | Landing page and menu | Cannot |
| :---- | :---- | :---- | :---- |
| Guest / Visitor (Unauthenticated) | Default unauthenticated state when visiting the site without logging in. | home.html. Menu: Home, Discover, Artists, About, Accessibility, Cart (prompts login/sign-up), Log In / Create Account. | Add items to cart, checkout, message users, review art, save favorites, request commissions, or access role portals. |
| Buyer (buyer) | Self-registration via email/password or OAuth (Google, Facebook, Apple); trigger handle\_new\_user assigns role \= 'buyer'. | home.html. Buyer navigation: Orders, Saved Items, Messages, Commissions, Notifications, Profile/Settings, Become a Seller. | Access any admin or seller dashboard pages; publish artworks; accept commissions. |
| Seller / Verified PWD Artist (artist) | An authenticated Buyer submits a PWD application with government proof; approved by an Admin or Super Admin. | artist/dashboard.html. Seller navigation: Dashboard, Artworks, Orders, Commissions, Reviews, Earnings, Manage Profile. | Access platform admin or governance suites; alter system taxonomies or branding settings; shop/buy artworks. |
| Platform Admin (admin) | Provisioned exclusively by Super Admin via the secure create-admin-account Edge Function. | admin/dashboard.html. Admin navigation: Overview, Applications, Users, Artworks, Reviews, Reports. | Create/suspend other admins; alter branding CMS; modify system settings; override audit logs. |
| Super Admin (super\_admin) | Initialized via database seed (seed.sql); cannot be created via public client endpoints. | admin/dashboard.html. Complete access to all operational suites plus System Branding, Settings, Admins, and Logs. | Cannot be suspended, demoted, or deleted via any front-end UI or standard operational API. |

## **Access control implementation details**

Client-side access is gated by authGuard.js and pageSetup.js, which intercept window loading, inspect the local authenticated JSON Web Token (JWT), query user role status, and redirect unauthorized attempts to home.html or auth/login.html. Unauthenticated Guests / Visitors have no auth.uid() session token and are restricted to read-only public views. Authenticated user roles are stored in public.profiles. When an account has the suspended flag set to true, client guards clear local storage and terminate the session immediately.

Server-side isolation is strictly governed by PostgreSQL Row Level Security (RLS) on all 23 database tables. Standard queries verify identity context via auth.uid(). Privileged operations evaluate security definer helper functions that execute with administrative permissions without granting direct table writes to clients:

* is\_admin(): Verifies if the requester possesses either the admin or super\_admin role.  
* is\_super\_admin(): Verifies specifically if the requester matches the super\_admin role.  
* is\_artist(): Verifies if the requester possesses an approved artist role.

If an account is flagged with suspended \= true in the public.profiles table, all RLS policies evaluate to false regardless of declared role, blocking unauthorized REST or GraphQL operations at the database level.

# **4\. Workflows**

## **Workflow 1: Account creation, sign-in, Admin provisioning, and becoming a Seller**

```

[ Guest / Visitor (Unauthenticated) ]
     │
     ▼ (Registers via Email/OAuth)
[ Buyer ]
     │
     ▼ (Submits PWD ID & Artwork Samples)
[ Seller Application: Pending ]
     │
     ▼ (Admin/Super Admin Approves)
[ Seller (Verified PWD Artist) ]

[ Super Admin ] ──(create-admin-account)──► [ Platform Admin ] (Temporary Credential Card)
                                                    │
                                                    ▼ (Forced Password Reset on Login)
                                            [ Active Admin ]
```

### **Step 1: Guest registration and authentication (F01, F02, F03)**

1. Unauthenticated Guests / Visitors attempting protected actions (such as adding items to cart, checkout, messaging, favoriting, or commissions) are redirected by authGuard.js to auth/login.html or auth/register.html to sign in or register as a Buyer.  
2. A Guest / Visitor accesses auth/register.html and enters an email, password, and full name, or chooses Continue with Google, Facebook, or Apple.  
3. The registration handler registers the credential with Supabase Auth. A database trigger (handle\_new\_user) generates a record in public.profiles with role \= 'buyer' and initialized fields in public.user\_profiles.  
4. Returning users log in at auth/login.html. Upon validation, authGuard.js determines their assigned role:  
   * buyer redirects to home.html or the prior browsing page.  
   * artist redirects to artist/dashboard.html.  
   * admin and super\_admin inspect the must\_change\_password flag. If true, the user is redirected to auth/reset-password.html. If false, they proceed to admin/dashboard.html.  
5. Forgotten passwords are recovered via auth/forgot-password.html, dispatching an authenticated recovery token link to the user's email address.

### **Step 2: Admin account provisioning by Super Admin (SA01)**

1. Super Admin navigates to admin/manage-admins.html and clicks "Create Admin".  
2. The Super Admin inputs the candidate's professional email, full name, and notes.  
3. The browser calls the Edge Function create-admin-account, authenticated using the Super Admin's JWT.  
4. The Edge Function verifies that the caller is a verified super\_admin, generates an cryptographically secure 16-character temporary password, creates the user in auth.users, and sets public.profiles.role \= 'admin' with must\_change\_password \= true.  
5. A secure one-time modal displays the generated credentials to the Super Admin. The Super Admin provides these credentials to the new Admin via an authorized communication channel.  
6. The action is permanently recorded in public.admin\_audit\_logs.  
7. Upon the new Admin's first login at auth/login.html, authGuard.js detects must\_change\_password \= true and restricts navigation exclusively to auth/reset-password.html until a new password is saved.

### **Step 3: Seller application and verification triage (C07, M02)**

1. An authenticated Buyer navigates to seller/apply.html.  
2. The applicant completes personal legal details, selects their primary disability classification, uploads an image of their government-issued PWD identification card, and uploads 1 to 3 portfolio sample images.  
3. File uploads are written to the encrypted private storage bucket seller-documents. A record is inserted into public.seller\_applications with status \= 'pending'.  
4. A Platform Admin or Super Admin opens admin/applications.html and reviews the application. The system generates temporary 2-minute signed URLs to inspect the uploaded PWD credentials securely.  
5. The Admin clicks Approve or Decline:  
   * If approved: The function approve\_seller\_application(application\_id) updates the applicant's role in public.profiles from buyer to artist, provisions an initial storefront record in public.artist\_profiles, and dispatches an acceptance notification.  
   * If rejected: The function reject\_seller\_application(application\_id, reason\_text) logs the operational note and dispatches an explanatory notification to the applicant.

## **Workflow 2: Discover and browse (F04-F08, S05)**

1. **Home & Curation (F04, S05):** An unauthenticated Guest / Visitor opens home.html. home.js queries public.system\_settings and public\_artworks to render active promotional hero banners, curated art picks, and the Meet the Makers section highlighting verified PWD creators. The footer provides access to the Help Center (help.html) and Accessibility Statement (accessibility.html).  
2. **Product Catalog Search (F05):** Navigating to shop/products.html invokes products.js. Users perform faceted filtering across categories (e.g., Painting, Sculpture, Digital Art), price thresholds, stock availability, and commission status. Catalog queries utilize PostgreSQL full-text search vectors against the search\_text column in public\_artworks, paginating results at 12 records per page.  
3. **Artist Directory & Profiles (F06):** Exploring artists.html displays active PWD artists. Clicking an artist opens artist-profile.html, driven by artistProfile.js. Guests / Visitors browse through four functional tabs:  
   * Portfolio: Visual showcase of past and sold creative works.  
   * Products: In-stock, ready-to-ship artworks available for immediate cart addition.  
   * Collections: Curated thematic groupings structured by the artist.  
   * Commissions: Custom commission availability, base rates, and submission guidelines.  
   * Authenticated buyers can click Follow to receive notifications when new art is posted.  
4. **Artwork Inspection (F07):** Opening an artwork displays shop/product-detail.html. productDetail.js pulls data from public\_artworks and public\_artwork\_images, displaying up to 6 gallery pictures with artist-supplied screen-reader alt text, technical dimensions, medium, weight, remaining inventory, and customer reviews with photo attachments.  
5. **Newsletter Opt-in (F08):** Unauthenticated Guests / Visitors can enter their email in the universal footer input. The system calls the subscribe\_to\_newsletter database function, which validates the address format, writes the record to public.newsletter\_subscribers, and displays a confirmation message.

## **Workflow 3: Favorites, following, and notifications (C08, S03)**

1. **Favoriting Artworks (C08):** Authenticated buyers click the Heart icon on any product card or detail view. The script calls toggle\_favorite(artwork\_id). The system inserts or deletes the corresponding row in public.favorites and updates the UI state. Saved items can be reviewed on shop/favorites.html.  
2. **Following Artists (C08):** Buyers click Follow on an artist profile or artwork page. The script calls toggle\_follow(artist\_id), modifying public.artist\_follows. When an artist uploads new inventory, automated triggers dispatch update events to their followers.  
3. **Notification Center (S03):** The application header monitors an unread notification count badge via notifications.js. Clicking the bell opens a slide-out drawer rendering events from public.notifications (e.g., order updates, commission replies, new follower alerts). Clicking an entry calls mark\_notifications\_read() and routes the user to the relevant order, commission, or conversation thread.

## **Workflow 4: Purchase, payment, fulfilment, and tracking (C01-C03, C09, A05)**

```
[ Cart (Authenticated Buyer) ]
          │
          ▼
   [ Checkout ] ──Selects Payment──► [ Online: GCash / Card ] ──► [ Hosted Gateway ]
          │                                                               │
          ├────────────────────────► [ Direct Payment / COD ]             ▼
          │                                   │                 [ Webhook Verified ]
          ▼                                   ▼                           │
   [ Order Created: Pending ] ◄───────────────────────────────────────────┘
          │
          ▼ (Artist Confirms & Marks Shipped)
[ Order Status: Shipped / In Transit ]
          │
          ▼ (Customer Confirms or Auto-Close)
[ Order Status: Delivered / Completed ] ──► [ Review Item (WF 5) ]
```

1. **Cart Management (C01):** Only authenticated Buyers (role \= 'buyer') can add ready-made artworks to their cart via quickAdd.js or productDetail.js. Buyer cart items are validated against active stock using the can\_cart\_artwork database function. The cart interface (shop/cart.html) lets customers adjust item quantities (1–99) and displays automatic warnings if requested quantities exceed available stock.  
2. **Checkout Execution (C02):** The buyer navigates to shop/checkout.html, verifies their saved shipping address, and selects a payment method (Cash on Delivery, Direct Payment to Artist, or Online Gateway). The client executes place\_order(). Because Sarihaya supports independent makers, items are grouped by seller, generating individual orders per artist while calculating separate flat shipping rates.  
3. **Payment Processing (C09):**  
   * Online Payments (GCash / Card): The client invokes the Edge Function create-payment with the order ID. The Edge Function calculates order totals server-side and requests an isolated checkout session from PayMongo or Xendit. The user is redirected to the provider's secure payment page. Upon successful payment, the provider sends a signed webhook event to the payment-webhook Edge Function, which runs record\_payment() to update payment\_status \= 'paid' and mark orders as 'confirmed'. Card details never reach Sarihaya servers.  
   * Direct Payment / COD: Orders are created with payment\_status \= 'pending'. For direct transfers, buyers upload their payment receipt into the dedicated order chat thread (Workflow 7).  
4. **Artist Fulfilment (A05):** The artist navigates to artist/orders.html. For direct payments, the artist verifies the receipt and clicks "Mark as Paid". The artist clicks "Confirm Order", packs the artwork, books local couriers, enters the third-party tracking reference, and clicks "Mark as Shipped".  
5. **Receipt and Completion (C03):** The customer tracks parcel progress via shop/orders.html (or shop/order-detail.html). Upon delivery, the customer clicks "Confirm Received", calling confirm\_order\_received() which transitions the status to 'delivered' and unlocks review submission. Unpaid online orders expire automatically after 24 hours via expire\_unpaid\_orders().

## **Workflow 5: Reviews and moderation (C04, S06, A08, M05)**

1. **Submitting a Review (C04):** Following item delivery, the buyer opens the order record on shop/order-detail.html and clicks "Write Review". The user provides a rating from 1 to 5 stars, writes feedback, and optionally uploads up to 3 image proofs. The submission triggers create\_review(), storing files in the public bucket review-images, saving the record to public.reviews, and invoking refresh\_artwork\_rating() to update the artwork's aggregate score.  
2. **Artist Feedback Interaction (A08):** The artist opens artist/reviews.html, filters feedback across their catalog, and submits a single response using reply\_to\_review(review\_id, reply\_text).  
3. **Abuse Reporting (S06):** If a customer or artist identifies inappropriate, abusive, or fraudulent content, they click "Report Review". The client calls report\_review(), logging the report into public.review\_reports with an explanation.  
4. **Administrative Moderation (M05):** A Platform Admin reviews flagged entries at admin/manage-reviews.html. The admin can dismiss the report via admin\_resolve\_review\_report() or remove the offending review. Removing a review recalculates the artwork's rating metrics automatically.

## **Workflow 6: Commission request, quote, payment, and completion (C05-C06, C10, A06-A07)**

1. **Brief Submission (C05):** An authenticated buyer visits an artist's profile with open commissions and clicks "Request Commission". On commissions/request.html, the buyer specifies the dimensions, medium, preferred completion deadline, target budget, and detailed instructions, attaching up to 5 visual reference files (stored in the private bucket commission-references). Submitting writes a record to public.commission\_requests with status \= 'pending'.  
2. **Artist Assessment & Quotation (A06):** The artist reviews the brief at artist/commissions.html. The artist can decline the request with an explanatory note or accept by issuing a binding quotation detailing the total price and completion date. The action runs respond\_to\_commission(), which starts an order-specific communication channel and sets status \= 'quoted'.  
3. **Quote Acceptance and Escrow Payment (C10):** The buyer inspects the quote at commissions/my-requests.html. Quotes remain valid for 7 calendar days before automatic expiration. The buyer can decline the quote or click "Accept & Pay". Accepting calls accept\_commission\_quote(), which initializes an order with order\_type \= 'commission' and opens the payment flow (Workflow 4, C09).  
4. **Milestone Progression and Proof Delivery (A07, C06):**  
   * The artist updates progress via commissions/updates.html using post\_commission\_update(). The artist uploads work-in-progress proof photos (written to the bucket commission-updates) and adds milestone notes (e.g., "Initial Sketch Completed", "Coloring & Detailing").  
   * The buyer tracks progress in real time on their commission status page.  
5. **Completion and Delivery:** Upon completing the artwork, the artist flags the project as finished, packs the piece, and inputs shipment tracking details. The customer confirms receipt upon arrival, completing the commission workflow.

## **Workflow 7: Messaging (S01)**

1. **Channel Initialization:** Conversations are initialized through explicit platform actions: clicking "Message Artist" on an artwork or profile page, initiating an order, or submitting a custom commission brief.  
2. **Real-time Messaging Interface:** Users open messages/inbox.html and select an active conversation, which loads chat.html. The view displays message history, sent attachments, and contextual metadata (e.g., related order status, commission brief previews).  
3. **Transmission and Polling:** Sent messages are validated and written to public.messages. The client executes an 8-second polling cycle against the public.my\_conversations view to fetch incoming messages, render dynamic typing indicators, and refresh unread message badges.

## **Workflow 8: Artist day to day (A01-A04, A09)**

1. **Storefront Analytics & Health Check (A01):** The artist signs into artist/dashboard.html to review storefront performance metrics: month-to-date sales, active orders to fulfill, open commission requests, aggregate store rating, follower counts, and low-stock alerts for products with 3 or fewer items remaining.  
2. **Inventory Publishing (A02):** The artist navigates to artist/add-artwork.html. They input the artwork title, select a medium category, enter dimensions, set price and inventory count, and upload up to 6 gallery images. For every uploaded image, the artist supplies accessible alt text describing the visual composition for visually impaired visitors using screen readers. Client validation ensures image sizes remain under 5 MB before writing records to public.artworks and public.artwork\_images.  
3. **Catalog Maintenance (A03):** From artist/my-artworks.html, artists can modify prices, update descriptions, publish drafts, or unpublish active listings. Deleting an artwork is permitted only if it has never been ordered; items tied to historic order records can only be unpublished to preserve audit trails.  
4. **Storefront Personalization (A04):** On artist/profile.html, the artist updates their public biography, uploads a profile photo, configures default regional shipping rates, and toggles their custom commission availability status.  
5. **Financial Records & Payout Ledger (A09):** The artist reviews artist/earnings.html to inspect gross platform sales, monitor paid versus pending cash balances, examine completed payouts, and download date-filtered transaction summaries in CSV format.

## **Workflow 9: Admin day to day (M01, M03-M07)**

1. **Operations Dashboard (M01):** Platform Admins access admin/dashboard.html, which aggregates key operational queues: pending PWD artist applications, flagged review reports, system user counts, and active catalog totals.  
2. **User Moderation (M03):** From admin/manage-users.html, admins can search user accounts across buyer and seller (artist) roles. Admins can suspend or reactivate accounts using admin\_set\_user\_suspended(). The database prevents Platform Admins from suspending or altering other Platform Admins or Super Admins.  
3. **Catalog Moderation (M04):** On admin/manage-artworks.html, admins inspect marketplace listings. If a listing violates platform guidelines, the admin can take it down via admin\_hide\_artwork(artwork\_id, reason), removing it from public search and notifying the artist.  
4. **Community Moderation (M05):** Admins review flagged customer reviews via admin/manage-reviews.html, dismissing malicious reports or deleting confirmed abusive content.  
5. **Auditing & Newsletter Export (M06, M07):** Admins can monitor overall sales metrics, inspect system orders, and export subscriber lists to CSV via admin/newsletter.html.

## **Workflow 10: Super Admin governance, branding CMS, and system configuration (SA01-SA05)**

```
[ Super Admin Console ]
     │
     ├─► Manage Admins (SA01) ──────► Create Admin, Issue One-Time Temp Password
     ├─► Branding CMS (SA02) ───────► Update Logos, Favicons, Dynamic Site Copy
     ├─► Homepage Curation (SA03) ──► Configure Hero Banners & Featured Spotlights
     ├─► System Settings (SA04) ────► Set Taxonomies, Timers, Commission Deadlines
     └─► Audit Logs & Esc (SA05) ───► Review Sensitive Admin Logs, Override Refunds
```

1. **Admin Lifecycle Management (SA01):** The Super Admin manages platform administrators at admin/manage-admins.html. The Super Admin creates new admin accounts (invoking the create-admin-account Edge Function), issues one-time credentials, and can promote, demote, or suspend regular admins. All actions write immutable audit records to public.admin\_audit\_logs.  
2. **System Branding CMS (SA02):** The Super Admin customizes site branding from admin/system-branding.html. The Super Admin can upload new primary header logos, light and dark brand marks, and browser favicons directly to the system-assets storage bucket. Changes update public.system\_settings, immediately refreshing client headers, loaders, and footers across the site.  
3. **Homepage Curation CMS (SA03):** Super Admins curate marketplace highlights at admin/homepage-curation.html, updating active promotional hero banners, linking featured collections, and showcasing specific PWD artists in the Meet the Makers section.  
4. **Platform Taxonomies & Global Timers (SA04):** From admin/system-settings.html, Super Admins configure system-wide constants stored in public.system\_taxonomies and public.system\_settings:  
   * Adding or archiving approved art mediums and disability classifications.  
   * Configuring the low-stock alert threshold (default: 3 units).  
   * Setting the unpaid order cancellation window (default: 24 hours).  
   * Setting the commission quote validity period (default: 7 calendar days).  
5. **Audit Logging & Escalated Disputes (SA05):** Super Admins monitor admin operations via admin/audit-logs.html. In the event of escalated transaction disputes, the Super Admin can review order histories and trigger super\_admin\_override\_refund() to transition an order from refund\_due to refunded, ensuring consumer protection when standard paths are exhausted.

## **Workflow 11: Accessibility and help (S04, S05)**

1. **Universal Accessibility Panel (S04):** An accessible widget anchored on every page opens via a persistent floating toggle or keyboard shortcut (Alt \+ A). The panel provides controls for:  
   * Font Scaling: 100%, 125%, and 150% sizing options.  
   * High Contrast: Inverts color palettes to high-contrast dark-on-light or light-on-dark modes.  
   * Dyslexia-Friendly Typography: Switches body text to the OpenDyslexic typeface and increases line spacing.  
   * Large Touch Targets: Increases button and link tap targets to at least 48x48 pixels for users with motor impairments.  
   * Reduced Motion: Disables transitions, carousels, and visual movement for users with vestibular sensitivities.  
2. **State Persistence:** For unauthenticated Guests / Visitors, accessibility choices are saved locally in browser localStorage. For authenticated Buyers and Artists, settings sync to public.user\_profiles.accessibility\_settings, persisting preferences across devices.  
3. **Help Center & Compliance (S05):** help.html provides screen-reader-optimized guides covering ordering, commission briefs, and account verification. accessibility.html details Sarihaya's formal accessibility policies, conformance standards, and direct accessibility feedback channels.

# **5\. Database**

The platform runs on a managed PostgreSQL schema containing 23 core relational tables, 13 performance-optimized views, 7 binary storage buckets, automated triggers, and 3 serverless Edge Functions.

## **Table summary**

| Table | Holds | Used by |
| :---- | :---- | :---- |
| profiles | Core identity, role (buyer, artist, admin, super\_admin), suspension status, must\_change\_password. (Unauthenticated Guests / Visitors have no profiles row.) | Supabase Auth, authGuard.js, all roles |
| user\_profiles | Extended user details, shipping addresses, telephone, synchronized accessibility JSON settings. | Profile management, Checkout, S02, S04 |
| artist\_profiles | Public maker details, professional bio, studio location, flat shipping fee, commission toggle. | Artist storefront, Catalog, A04, F06 |
| seller\_applications | Verified PWD seller requests, disability classifications, proof document links, review outcomes. | Seller onboarding, Admin review, C07, M02 |
| artworks | Artwork listings, medium, dimensions, price, inventory quantity, publication status, search vector. | Catalog, Cart, Artist inventory, F05, A02 |
| artwork\_images | Gallery image URLs, display ordering indices, accessible screen-reader alt text strings. | Product detail, Catalog displays, F07, A02 |
| cart\_items | Current shopping cart items, selected quantities, references to authenticated buyer owner identities. | Shopping cart, Checkout, G02, C01 |
| favorites | Wishlist records linking authenticated customer accounts to favorited artwork IDs. | Product detail, Wishlist page, C08 |
| artist\_follows | Follower relationships linking customer user IDs to followed artist profile IDs. | Artist profiles, Notifications, C08, S03 |
| notifications | System alerts, delivery updates, quote notifications, read/unread states, destination target URLs. | Header bell, Notification center, S03 |
| orders | Top-level order records, buyer ID, artist ID, order\_number, status, payment method/status, shipping and total charges. | Checkout, Fulfillment, Tracking, G03, C02, A05 |
| order\_items | Line-item breakdowns, historical unit prices at time of purchase, quantities, artwork linkages. | Orders, Earnings calculations, C02, A09 |
| payments | Gateway reference codes, payment methods (GCash, Card, COD, Direct), payment statuses. | Payment webhook, Checkout, C09, SA05 |
| reviews | Verified purchase ratings (1-5), written reviews, artist reply text strings, moderation visibility flags. | Product reviews, Moderation, C04, A08, M05 |
| review\_reports | Moderation flags for inappropriate reviews, reporting user IDs, operational status flags. | Review moderation, S06, M05 |
| conversations | Direct communication channels linking participants, contextual order IDs, and commission brief IDs. | Direct messaging suite, S01 |
| messages | Individual chat messages, sender references, message bodies, attachment storage paths, read states. | Direct messaging suite, S01 |
| commission\_requests | Custom commission briefs, dimension specifications, buyer budgets, deadlines, quotation terms. | Commissions module, C05, A06 |
| commission\_updates | Work-in-progress milestone posts, written progress descriptions, proof attachment storage paths. | Commission tracking, C06, A07 |
| newsletter\_subscribers | Verified newsletter subscriber email addresses, opt-in timestamps, active status toggles. | Footer subscription, Admin export, F08, M06 |
| system\_settings | Dynamic platform settings, primary logo paths, favicon paths, site copy, global timer constants. | Branding CMS, Curations, SA02, SA04 |
| system\_taxonomies | Standardized catalog classifications, approved art mediums, certified disability classifications. | Filtering, Artwork uploads, F05, SA04 |
| admin\_audit\_logs | Immutable operational audit trails tracking administrative actions, timestamps, and target records. | Governance, Super Admin tools, SA01, SA05 |

## **Views, functions, Edge Functions, and storage buckets**

| Kind | Names |
| :---- | :---- |
| Views (13) | public\_artworks, public\_artwork\_images, public\_artist\_profiles, public\_reviews, my\_cart, my\_orders, my\_commission\_requests, commission\_update\_feed, my\_conversations, my\_favorites, my\_following, my\_notifications, my\_earnings |
| Key Functions | is\_admin(), is\_super\_admin(), is\_artist(), handle\_new\_user(), place\_order(), can\_cart\_artwork(), cancel\_my\_order(), confirm\_order\_received(), create\_review(), refresh\_artwork\_rating(), report\_review(), respond\_to\_commission(), accept\_commission\_quote(), post\_commission\_update(), approve\_seller\_application(), reject\_seller\_application(), admin\_set\_user\_suspended(), admin\_hide\_artwork(), super\_admin\_override\_refund() |
| Edge Functions (3) | create-payment (gateway checkout initialization), payment-webhook (secure gateway webhook verification), create-admin-account (Super Admin administrator provisioning) |
| Storage Buckets (7) | artwork-images (Public), user-avatars (Public), review-images (Public), system-assets (Public), seller-documents (Private encrypted), commission-references (Private encrypted), commission-updates (Private encrypted) |

# **6\. Security and accessibility**

## **Security architecture**

1. **Unauthenticated Guest / Visitor Boundary & Route Guards:** Unauthenticated Guests / Visitors have no database session token (auth.uid() is null), can only query read-only public views (public\_artworks, public\_artwork\_images, public\_artist\_profiles, public\_reviews) under RLS, and are redirected by authGuard.js to log in or register as a Buyer before accessing cart, checkout, messaging, or dashboard routes.  
2. **Super Admin Privilege Isolation:** The super\_admin role cannot be granted through client-accessible procedures. The primary Super Admin account is seeded via encrypted database migrations. Only users with the super\_admin role can execute the create-admin-account Edge Function, adjust system branding assets, modify core platform timers, or trigger manual refund status overrides.  
3. **Provisioning Credential Safety:** The create-admin-account Edge Function creates administrative users with a temporary password and flags them with must\_change\_password \= true. On the Supabase Free tier, credentials can be displayed to the Super Admin via a one-time modal for manual handover. When the provisioned admin logs in, authGuard.js restricts navigation exclusively to auth/reset-password.html until a new password is set.  
4. **Private Storage Protection:** Sensitive documents (PWD IDs, medical cards, custom commission references) reside in private storage buckets. Public access is disabled. Files are viewed via temporary 2-minute signed URLs generated using createSignedUrl(), preventing persistent exposure.  
5. **Payment Security:** Payment processing is handled exclusively through serverless Edge Functions. Financial transaction records are marked as paid only after verifying the payment gateway's cryptographic signature via the payment-webhook Edge Function.  
6. **Row Level Security (RLS) Enforcement:** Every table enforces RLS. Client sessions query records using restricted views or security definer procedures. Suspended accounts have their database queries blocked by checking the `suspended` flag in `profiles`.

## **Accessibility architecture**

1. **Inclusive Visual Design:** The interface adheres to WCAG 2.1 Level AA requirements, maintaining contrast ratios of at least 4.5:1 for standard body text and 3:1 for graphical interface elements.  
2. **Universal Accessibility Panel:** The accessibility panel is present across all pages. Settings include 100% to 150% text scaling, high-contrast mode, OpenDyslexic font mode, larger interactive buttons, and reduced motion toggles. Settings persist in localStorage for unauthenticated guests / visitors and synchronize with user profiles for authenticated accounts.  
3. **Mandatory Screen-Reader Text:** To assist visually impaired buyers, artists must supply descriptive alt text for every uploaded artwork image before publishing.  
4. **Assistive Navigation Support:** All interactive controls include explicit ARIA landmarks, roles, and live regions (aria-live="polite") for dynamic notifications and cart updates. Focus states remain visible throughout the interface, and all functions can be navigated via keyboard controls.

# **7\. Key rules and limits**

| Rule or limit | Specification |
| :---- | :---- |
| Artwork gallery images | Exactly 1 to 6 images per artwork; JPEG, PNG, or WebP format; maximum 5 MB per file; descriptive alt text required. |
| Cart quantities | Minimum 1 unit; maximum 99 units per line item, bounded by active seller inventory. |
| Catalog pagination | Exactly 12 artworks loaded per catalog page view. |
| Commission reference files | Maximum 5 files per commission brief; maximum 10 MB per file. |
| Review images | Maximum 3 photo attachments per verified review; maximum 5 MB per file. |
| Low-stock alert threshold | Configurable in system\_settings; defaults to 3 units remaining. |
| Unpaid order expiration | Unpaid online checkout sessions expire automatically after 24 hours. |
| Commission quote validity | Binding artist quotations expire automatically after 7 calendar days if unaccepted. |
| Private document access | PWD verification cards and private attachments generate signed links valid for exactly 2 minutes. |
| Rate limits | Contact forms and reviews: maximum 5 submissions per minute per IP; newsletter signups: maximum 3 per hour per IP. |
| Administrative onboarding | Provisioned admins must update their temporary password on first login before accessing dashboard tools. |
| Super Admin immutability | The super\_admin account cannot be suspended, demoted, or deleted via client application scripts. |

