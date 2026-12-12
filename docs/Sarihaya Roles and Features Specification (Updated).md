# **Sarihaya System Roles and Features Specification**

Technical Architecture, Access Control Models, and Functional Capabilities Matrix

# **1\. Overview & Role Architecture**

Sarihaya ("Sari-Saring Likha, Iisang Hiraya") is a specialized, accessible e-commerce and portfolio web marketplace engineered to empower Filipino artists with disabilities (PWDs). The platform enables verified PWD creators to showcase independent portfolios, sell physical and digital ready-made artworks, negotiate custom commissions, and receive equitable economic remuneration.

The platform employs a decoupled, multi-tiered architecture that segregates public browsing, consumer transactions, creator operations, and compliance oversight. System authorization is structured around a strict 5-tier access model designed to enforce operational boundaries, minimize unauthorized access, and ensure high accessibility standards:

* **Guest / Visitor (Unauthenticated):** Public anonymous browsing session for unauthenticated users who have not logged in, with no identity record in the database auth schema (`auth.uid()` is null).  
* **Customer / Buyer (`buyer`):** Standard registered consumer authenticated via email credentials or third-party OAuth providers.  
* **Verified PWD Artist / Seller (`artist`):** Fully vetted merchant identity granted to verified PWD creators to manage catalog items and commission pipelines.  
* **Platform Administrator (`admin`):** Operational moderator responsible for content vetting, seller verification, and user management.  
* **Super Administrator (`super_admin`):** Institutional owner entity executing system governance, role provisioning, audit oversight, and CMS branding configuration.

## **Database & Security Enforcement**

Platform routing and client-side view rendering are governed by client-side route middleware (`authGuard.js`) and dynamic presentation components (`siteHeader.js`). However, functional security and data boundaries are enforced at the database layer using Supabase PostgreSQL infrastructure:

* **Row-Level Security (RLS) Policies:** Every public-schema relation enforces declarative RLS policies tied to `auth.uid()`, validating record ownership or platform privilege before executing `SELECT`, `INSERT`, `UPDATE`, or `DELETE` commands.  
* **SECURITY DEFINER Functions:** Sensitive operations—such as seller approval workflows, balance adjustments, and audit log generation—are executed via PostgreSQL Remote Procedure Calls (RPC) configured as `SECURITY DEFINER` to bypass public RLS while enforcing strict operational constraints.  
* **Authorization Helpers:** Access verification is standardized through internal SQL helper functions, including `is_admin()`, `is_super_admin()`, and `is_artist()`, which query normalized user roles and cache session validation directly within PostgreSQL execution plans.

# **2\. Account Creation & Provisioning Sequence**

The lifecycle and authorization tier of any account are governed by discrete enrollment mechanisms and administrative handshakes.

| System Role | Provisioning Entity | Onboarding & Authentication Flow | Default Landing Route |
| :---- | :---- | :---- | :---- |
| **Guest / Visitor (Unauthenticated)** | None | Implicit, unauthenticated client session initialized by browser HTTP request without logging in. | `/ (Home)` |
| **Customer / Buyer (`buyer`)** | Self-Service User | Self-registration via email/password or OAuth (Google, Facebook, Apple); database trigger `handle_new_user` assigns initial `role = 'buyer'`. | `/ (Home)` |
| **Verified PWD Artist / Seller (`artist`)** | Admin / Super Admin | Existing authenticated buyer submits documentation via `/seller/apply`; promoted to `artist` upon executing `approve_seller_application`. | `/seller/dashboard` |
| **Platform Admin (`admin`)** | Super Administrator | Generated inside the Super Admin panel via `create-admin-account` Edge Function; credential delivery with `must_change_password = true`. | `/admin/dashboard` |
| **Super Admin (`super_admin`)** | Database Seed | Pre-seeded during infrastructure deployment via `seed.sql` for lead organization (Tahanang Walang Hagdanan, Inc.); zero public registration vectors. | `/admin/dashboard` |

# **3\. Detailed Breakdown of Roles and Features**

## **3.1 Guest / Visitor (Unauthenticated)**

Transient browser session accessing the platform without logging in or holding session tokens.

* **Allowed Features:**  
  * Browse public homepage and discover catalog (multi-facet search, category filter, sort, 12/page).  
  * Browse public Artists Directory and portfolio pages (Portfolio, Products, Collection, Commissions tabs).  
  * View Artwork Detail pages (up to 6 gallery images, specs, ratings, masked customer reviews).  
  * Access and persist client-side accessibility settings via the Accessibility Panel (stored in browser `localStorage`).  
  * Read Help Center resources, FAQs, and Accessibility Statement.  
  * Submit email addresses for newsletter subscription.  
  * Access authentication interfaces (Login, Register, Password Recovery).  
* **Navigation & Menu Scope:**  
  * Home, Discover, Artists, About, Help Center, Accessibility Toggle, Cart (prompts login/sign-up), and Sign In / Register triggers.  
* **Restrictions (Cannot Do):**  
  * Cannot add items to a cart or initiate checkout workflows (redirected to log in or register as a Buyer).  
  * Cannot persist cross-device favorites or follow PWD artists.  
  * Cannot submit custom commission requests or initiate 1-on-1 direct messaging.  
  * Cannot post ratings, submit reviews, or report platform content.  
  * Cannot apply for PWD Seller verification without creating and logging into a Buyer account; cannot access restricted Buyer, Seller, Admin, or Super Admin portals.

## **3.2 Customer / Buyer (`buyer`)**

A registered consumer account authenticated via standard credentials or third-party OAuth, containing a verified record within `auth.users` and the public profile schema.

* **Allowed Features:**  
  * *Account & Security:* Self-service credential management, password reset triggers, public avatar uploading, delivery address book management, and notification preference controls.  
  * *Accessibility Sync:* Cloud synchronization of Accessibility Panel settings across devices (100%, 125%, 150% text scaling; high-contrast mode; dyslexia-friendly typography and line spacing; expanded click targets; reduced motion).  
  * *Social & Engagement:* Save items to persistent Saved Items lists, follow PWD artists, and receive in-app notification indicators (bell icon with unread counts).  
  * *Commerce & Checkout:* Persistent multi-device cart management, automated per-artist order splitting upon checkout execution, and multi-channel payment selection (Cash on Delivery, Direct Payment to Artist, or Integrated Online Gateway via GCash/Card handled by PayMongo/Xendit).  
  * *Order Lifecycle Management:* Track personal order states (Pending, To Receive, To Review, Cancelled), cancel unconfirmed orders, and execute final delivery confirmation ("I received my order").  
  * *Commissions & Communication:* Submit formal commission briefs (specified budget, completion deadline, description, and up to 5 private reference image uploads) to available artists; accept or decline quotes (enforcing a 7-day expiration window); fund approved commissions; review step-by-step progress updates; conduct 1-on-1 text conversations with artists.  
  * *Feedback & Progression:* Submit post-delivery product ratings (1 to 5 stars with up to 3 image uploads), edit or delete personal reviews, report abusive reviews, and access the PWD verification application route (`/seller/apply`).  
* **Navigation & Menu Scope:**  
  * Customer Header: Notifications menu, Saved Items, Orders, Commissions, Account Settings, Accessibility Panel, Cart, and Logout trigger.  
* **Restrictions (Cannot Do):**  
  * Cannot publish, list, or sell artworks on the marketplace.  
  * Cannot access Artist Studio portals, artist-specific analytics, or order fulfillment tools.  
  * Cannot access moderation panels, platform configuration, or administrative dashboards.

## **3.3 Verified PWD Artist / Seller (`artist`)**

A verified merchant account credentialed through administrative review of official PWD identity cards, portfolio history, and vetting criteria.

* **Allowed Features:**  
  * *Artist Dashboard:* Operational overview displaying onboarding checklists, catalog counters (published vs. draft), total follower counts, monthly gross sales metrics, 6-month historical revenue visualization, pending order confirmation queues, low-stock alerts (flagged at 3 or fewer remaining units), and action badges.  
  * *Artwork & Catalog Engine:* Upload ready-made artworks including comprehensive metadata, category taxonomies, physical dimensions, material composition, price, available inventory, descriptive tags, and up to 6 gallery assets with mandatory screen-reader alt text; edit, publish, unpublish, or delete artworks (restricted if tied to active orders).  
  * *Public Studio Customization:* Configure public-facing portfolio attributes, including artist biography, creative tagline, lived journey narrative, artistic inspirations, milestone achievements, primary mediums, social links, base delivery fee, commission availability toggles, base commission pricing, and standard turnaround timelines.  
  * *Fulfillment Pipeline:* Monitor incoming orders and payment verification states; accept, prepare, and flag orders as shipped; verify and manually mark direct-to-artist payments as settled; execute order cancellations prior to shipment with required mandatory rationale (automatically restoring stock levels).  
  * *Commission Workflow:* Review commission inquiries; issue binding proposals specifying price and estimated delivery date, or reject inquiries with feedback; transition active commissions across In Progress and Completed states; publish text updates and progress photos to buyers.  
  * *Buyer Engagement & Financial Records:* Respond to buyer inquiries within context-bound messaging threads (initiated via orders or commissions); review and filter customer ratings; publish a single official response per review; report abusive reviews; view granular sales ledgers filtered by payment mechanism and fulfillment status, with CSV data export.  
* **Navigation & Menu Scope:**  
  * Artist Portal Navigation: Dashboard, Artworks Studio, Orders Hub, Commissions Manager, Messages, Reviews, Earnings & Payouts, Profile Customizer, Accessibility Panel, and Account Settings.  
* **Restrictions (Cannot Do):**  
  * Cannot perform buyer purchasing actions: restricted from adding items to a cart, checking out, purchasing from other artists, saving favorites, or submitting commission requests.  
  * Cannot browse public storefront pathways as a buyer while authenticated within the artist role.  
  * Cannot access platform-wide administrative functions or inspect other sellers' private sales records.

## **3.4 Platform Administrator (`admin`)**

An operational oversight account provisioned to maintain platform integrity, verify merchant credentials, and moderate transactions and media.

* **Allowed Features:**  
  * *Admin Dashboard:* Central hub monitoring pending PWD verification queues, active review flags, total registered user metrics, active artist counts, published artwork statistics, and platform directories.  
  * *PWD Seller Verification:* Access submitted government PWD identification cards, medical credentials, and sample works via cryptographically signed temporary storage URLs (restricted to a 2-minute validity window); execute formal application approval (promoting the `buyer` to `artist` and initializing public database records) or decline applications with mandatory rejection rationale.  
  * *User Account Moderation:* Search, filter, and inspect user profiles (`buyer`, `artist`); apply account suspensions or reactivations (enforced across client routing and database RLS).  
  * *Content & Review Moderation:* Audit all marketplace listings (including drafts, active, and hidden states); force-hide non-compliant artworks, revert cleared listings to draft status, or delete listings lacking transactional dependencies; inspect flagged reviews, dismiss invalid moderation reports, or delete violating reviews (automatically triggering dynamic recalculation of artwork average ratings).  
  * *Operational Reporting:* Platform-wide tracking of order and commission fulfillment statuses; search, filter, and export newsletter subscriber databases to CSV; generate date-bounded platform sales reports and operational activity logs in CSV format; maintain Help Center documentation, system FAQs, and accessibility feedback tickets.  
* **Navigation & Menu Scope:**  
  * Administrator Portal: Dashboard, Seller Applications, Artworks Moderation, Reviews Moderation, User Directory, Orders & Commissions Monitor, Reports & Exports, Help Center Manager, and Profile Settings.  
* **Restrictions (Cannot Do):**  
  * Cannot provision, promote, demote, or suspend other Platform Administrator or Super Administrator accounts.  
  * Cannot modify core site branding, global logos, system navigation architecture, or platform-wide configuration settings.  
  * Cannot conduct purchasing actions, list personal artworks for sale, or access unflagged private communications between users.

## **3.5 Super Administrator (`super_admin`)**

The primary institutional authority and governance account reserved for lead organizational administrators (e.g., Tahanang Walang Hagdanan, Inc.).

* **Allowed Features:**  
  * *Inherited Capabilities:* Full access to all Platform Administrator capabilities.  
  * *Admin Provisioning & Governance:* Create regular Platform Administrator accounts via the Super Admin portal (leveraging the `create-admin-account` Supabase Edge Function with temporary password generation, one-time credential handover cards or automated email dispatch, and an enforced `must_change_password = true` trigger on first authentication); promote standard buyers to administrators, demote administrators to standard buyers, and suspend or reactivate administrator credentials.  
  * *CMS & Global Brand Management:* Upload and update primary navigation brand assets, dark/light footer logos, and browser favicons; maintain global site attributes (system title, announcement bar copy, global footer text, partner attribution copy, and About page content); curate homepage hero banners, spotlighted collections, and "Meet the Makers" features directly via UI controls without codebase changes.  
  * *System Configuration & Taxonomies:* Dynamically manage marketplace artwork categories, medium tags, and disability classification taxonomies; configure system parameters and automated background timers (e.g., low-stock threshold triggers, 24-hour unpaid order cancellation expirations, 7-day commission quote expirations, and API rate limits).  
  * *System Audit Logs & Dispute Overrides:* Review immutable system audit logs recording high-risk administrative operations (seller vetting, account suspensions, manual content removal, role updates); manually override blocked order and commission states; authorize and execute escalated refund disbursements (transitioning state from `refund_due` to `refunded`).  
* **Navigation & Menu Scope:**  
  * Super Admin Suite: Super Admin Overview, Admin Management, Audit Logs, System Settings & Timers, Taxonomy Manager, CMS & Brand Customizer, and all standard Platform Administrator operational tabs.  
* **Restrictions (Cannot Do):**  
  * Cannot engage in storefront commerce: restricted from adding items to a cart, placing orders, or listing artworks for sale.  
  * Restricted from accessing private 1-on-1 customer-artist messaging records unless explicitly attached to a formal dispute escalation.

# **4\. Cross-Role Shared & Accessibility Features**

Sarihaya enforces web accessibility as a fundamental operational requirement. Accessibility tools are integrated across every customer, seller, and administrative interface.

## **Universal Accessibility Panel (S04)**

The Accessibility Panel is available globally across all public, authenticated, and administrative routes (including authentication screens):

* **Text Size Scaling:** Variable interface magnification supporting Normal (100%), Large (125%), and Extra Large (150%) typography scaling without breaking layout flow.  
* **High Contrast Mode:** High-contrast color engine meeting enhanced contrast thresholds across text, structural borders, and focus rings.  
* **Dyslexia-Friendly Typography:** Global font toggle to specialized dyslexia-friendly typefaces accompanied by expanded letter-spacing and line-height styling.  
* **Expanded Target Areas:** Enlarges interactive touch and click targets across buttons, links, inputs, and form controls.  
* **Reduced Motion Engine:** Disables non-essential CSS animations, smooth-scrolling routines, and layout transitions to prevent vestibular disorientation.  
* **Data Persistence Layer:** Guest / Visitor preferences are retained locally via `localStorage`; authenticated user choices are synchronized to the remote `user_profiles` table, maintaining visual settings across disparate devices.

## **Accessibility Architecture & WCAG Compliance**

The application interface is structured to satisfy WCAG 2.1 Level AA compliance criteria:

* **Bypass Blocks:** Global skip-to-content links positioned at the DOM root to bypass header navigation using standard keyboard controls.  
* **Semantic Landmarks:** Structured implementation of native HTML5 landmarks (`header`, `nav`, `main`, `aside`, `footer`) and ARIA roles for screen-reader navigation.  
* **Focus Management:** Visible, high-contrast focus rings around active interactive elements, combined with keyboard traps inside modal dialogues.  
* **Mandatory Image Descriptions:** Upload pipelines for artworks and review attachments require descriptive alt-text input before assets are stored.  
* **Institutional Documentation:** Dedicated, permanently accessible routes detailing the official Accessibility Statement and Help Center support channels.

# **5\. Role Comparison Matrix**

The following matrix contrasts operational permissions, security clearances, and functional access across all five system tiers.

| System Capability | Guest / Visitor | Buyer | Seller (Artist) | Admin | Super Admin |
| :---- | :---- | :---- | :---- | :---- | :---- |
| Browse Catalog, Portfolios & Artworks | Yes | Yes | Restricted | Yes | Yes |
| Local Accessibility Settings | Yes | Yes | Yes | Yes | Yes |
| Cross-Device Accessibility Sync | No | Yes | Yes | Yes | Yes |
| Cart Management (Add / Edit / Remove) | No | Yes | No | No | No |
| Standard Multi-Method Checkout Engine | No | Yes | No | No | No |
| Order Tracking & Delivery Confirmation | No | Yes | No | Monitor | Monitor |
| Favorites Management & Artist Following | No | Yes | No | No | No |
| Submit Custom Commission Requests | No | Yes | No | No | No |
| 1-on-1 Contextual Direct Messaging | No | Yes | Yes | No | Dispute Only |
| Post Ratings, Reviews & Visual Proofs | No | Yes | No | Moderate | Moderate |
| Apply for PWD Artist Verification | No | Yes | No | No | No |
| Upload & Manage Artwork Catalog | No | No | Yes | Moderate | Moderate |
| Manage Public Portfolio & Journey | No | No | Yes | No | No |
| Fulfill Orders & Manage Dispatches | No | No | Yes | Monitor | Override |
| Negotiate Quotes & Fulfill Commissions | No | No | Yes | Monitor | Override |
| Access Sales Analytics & CSV Export | No | No | Yes | Platform | Platform |
| Review PWD Documents via Signed URLs | No | No | No | Yes | Yes |
| Moderate Listings, Accounts & Reviews | No | No | No | Yes | Yes |
| Export Platform Reports & Subscribers | No | No | No | Yes | Yes |
| Provision & Suspend Administrator Accounts | No | No | No | No | Yes |
| CMS Brand Management & Hero Curation | No | No | No | No | Yes |
| Configure Taxonomies, Timers & Rules | No | No | No | No | Yes |
| Inspect Immutable Platform Audit Logs | No | No | No | No | Yes |
| Resolve Escalated Financial Disputes | No | No | No | No | Yes |

