# Sarihaya Role Documentation

Dec 8, 2026 · @pea

## Overview

Sarihaya has three roles (customer, artist, admin). This document lists each role's modules and functions, how important each one is, and whether it is built, based on reading the code in the Sarihaya-main project (pages, scripts, database SQL and docs/FEATURE\_NOTES.md). Nothing was run against a live Supabase project, so test each Done item once before your defense.

| Term | Meaning |
| --- | --- |
| Priority: High | Needed for the five priority tasks of the capstone (discover, artist profiles, product and cart, commission request, purchase and order tracking) or for security. The system fails its purpose without it. |
| Priority: Medium | Completes a role's duties or supports the main flow. The system works without it but feels incomplete. |
| Priority: Low | Nice to have. Can be written as future work. |
| Status: Done | The page, script and database rules all exist and work together. |
| Status: Needs revision | Exists, but is partial, has placeholder content, or is missing one piece (stated in Notes). |
| Status: Not made | No working page or code yet. |

| Role | How a person gets it | What they do |
| --- | --- | --- |
| Customer (buyer) | Default for every new account. Nobody can sign up as artist or admin. | Browse, search, buy, track orders, request commissions, chat with artists, review purchases. Sees the storefront pages: Home, Discover, Artists, About. |
| Artist | A customer applies with a PWD ID, and an admin approves the application. | Upload and sell artworks, handle orders and commission requests, reply to reviews and messages, edit the public portfolio. Cannot buy and sees only artist pages. |
| Admin | Set by hand in the database with one SQL line. | Review seller applications and see the user list. Cannot shop or message and sees only admin pages. |

## Access rules by role

Each role sees only its own pages. Customers keep Home, Discover, Artists and About because that is how they find and buy artworks; artists and admins no longer see them. One of the six rules below is done and the other five are High priority. Assumption: visitors who are not logged in can still browse the storefront and register.

| Rule | Applies to | Priority | Status | Notes |
| --- | --- | --- | --- | --- |
| Customer menu and pages | Customers | High | Done | Home, Discover, Artists, About, search, cart, My Orders, My Commissions, Messages and Profile are shown and work. |
| Artist sees only artist pages | Artists | High | Needs revision | The menu should show only Artist Dashboard, My Artworks, Orders, Commission Requests, Reviews, Public Profile, Messages and Profile. Today siteHeader.js also adds Home, Discover, Artist, About, search, cart and My Orders. Check the footer links too. |
| Admin sees only admin pages | Admins | High | Needs revision | The menu should show only the Admin Dashboard, Seller Applications and the admin tools. Today it also shows Home, Discover, Artist, About and search. |
| Artists cannot buy | Artists | High | Needs revision | Remove the cart, quick add, Checkout, Order Confirmation, My Orders and Order Detail for artists. Today cart.js, checkout.js, myOrders.js, orderConfirmation.js and orderDetail.js accept artists, and the database cart and order rules allow artist buyers (only their own artwork is blocked). |
| Storefront pages closed to artists and admins | Artists, admins | High | Needs revision | Home, Discover, Artists, About, the artist portfolio and the artwork pages use setupPublicPage, which never redirects. Send artists and admins to their own dashboard instead. |
| Landing page after login | All roles | High | Needs revision | ROLE\_HOME in constants.js sends every role to Home, and index.html opens Home for everyone. Artists should land on the Artist Dashboard, admins on the Admin Dashboard, customers on Home. |

## Accessibility settings (all roles)

Customers, artists and admins all need accessibility settings on every page, because the target artists are PWDs. Today only text size exists (Normal, Large 125%, Extra large 150%), and it can be changed only on the Profile page. Of 11 items, 1 is done, 2 need revision and 8 are not made.

| Function | Applies to | Priority | Status | Notes |
| --- | --- | --- | --- | --- |
| Text size setting | All roles | High | Needs revision | The saved size is applied on every page, but the only control is on the Profile page. Visitors on the login and register pages have no control. |
| Accessibility panel on every page | All roles and visitors | High | Not made | A header button that opens all settings from any page. |
| Save settings to the account | All roles | High | Not made | Settings are kept in the browser only, so they are lost on another device or after clearing site data. |
| High contrast mode | All roles | High | Not made | No contrast option exists. |
| Reduce motion setting | All roles | Medium | Needs revision | Nine page stylesheets follow the device setting. Artist, admin, login, messages and several other stylesheets do not, and there is no toggle. |
| Dyslexia-friendly font and text spacing | All roles | Medium | Not made | Line and letter spacing and a readable font choice. |
| Larger buttons and click targets | All roles | Medium | Not made | Helps users with limited hand control. |
| Alt text for artwork pictures | Artists, customers | Medium | Not made | Upload Artwork has no alt text field, so blind customers hear no description of a piece. |
| Basics: skip link, form labels, visible focus outlines, ARIA labels | All roles | High | Done | Skip link on all 32 pages, visible focus outlines, and ARIA labels throughout. |
| Testing with a screen reader, keyboard only and zoom | All roles | High | Not made | Test the pages of each role, not only the shop. None has been done. |
| Accessibility statement and help page | All roles | Low | Not made | Explains the settings and how to ask for help. |

## Customer (buyer)

Every High-priority customer function is done: 23 of 32 are done, 4 need revision and 5 are not made. Home, Discover, Artists and About belong to this role only; artists and admins no longer see them.

| Module | Function | Priority | Status | Notes |
| --- | --- | --- | --- | --- |
| Account | Register, log in, log out | High | Done | New accounts are always created as buyers. |
| Account | Forgot and reset password | Medium | Done | Both pages and scripts exist. |
| Account | Social login (Google, Facebook, Apple) | Low | Not made | Listed as not yet built in the feature notes. |
| Browse | Home page: hero, categories, featured artworks | High | Done | Open to customers and visitors. Artists and admins should be sent to their dashboard (see Access rules). |
| Browse | Home page: makers strip | Medium | Needs revision | Uses a fixed list of names in home.js, not artists from the database. |
| Browse | About page | Medium | Needs revision | Feature notes say to replace the placeholder text. |
| Browse | Discover (shop) with filters and sort | High | Done | Category, price range, open for commissions, newest, top rated, best selling, price. Loads 12 at a time. |
| Browse | Header search | High | Done | Opens Discover with the search text. |
| Browse | Artists catalog | High | Done | Search and paging are done by the database. |
| Browse | Artist portfolio (Portfolio, Products, Collection, Commissions tabs) | High | Done | Public page. |
| Browse | Artwork detail: gallery, specifications, tags, stock, ratings | High | Done | Up to 6 pictures per artwork. |
| Browse | Saved artworks (hearts) | Low | Needs revision | Kept in this browser only. There is no saved-items page, and the list is lost on another device. |
| Buy | Cart: add, change quantity, remove, suggestions | High | Done | Customers cannot add their own artwork (checked in the database). |
| Buy | Checkout: delivery address, payment method, summary | High | Done | Cash on delivery or direct payment to the artist. One order is created per artist. |
| Buy | Online payment (GCash, cards) | Medium | Not made | Needs a Supabase Edge Function and a provider such as PayMongo or Xendit. |
| Buy | Order confirmation and contact seller | High | Done |  |
| Buy | My Orders (pending, to receive, to review) | High | Done |  |
| Buy | Order tracking with progress steps | High | Done | Placed, confirmed, preparing, shipped, delivered. |
| Buy | "I received my order" | High | Done |  |
| Buy | Review and rating after delivery | Medium | Done | Verified purchases only. The customer can edit or delete the review. |
| Commission | Commission request form (concept, budget, deadline, references) | High | Done | Customers only. Artists cannot send requests. |
| Commission | My Commissions: status and cancel | Medium | Done |  |
| Commission | Progress updates page | Medium | Needs revision | The page, styles and database table exist, but js/pages/commissionUpdates.js is missing and no page links to it. |
| Messages | Inbox and chat with an artist | High | Done | Checks for new messages every few seconds. |
| Messages | Notice when an artist answers a commission | Medium | Done | Appears in the customer's Messages. |
| Profile | Profile: photo, name, about, location, phone, interests | Medium | Done |  |
| Profile | Settings: password change, notifications, privacy, language | Low | Not made | Only name, photo and text size exist. |
| Seller | Apply to become an artist | High | Done | Identity form with PWD proof. The result shows on the Profile page. |
| Other | Newsletter signup in the footer | Low | Done |  |
| Other | 404 error page | Low | Not made | pages/errors/404.html is an empty file. |
| Other | Report a review, photos in reviews | Low | Not made | Listed as not built in the feature notes. |
| Other | Header badges for cart count and unread messages | Low | Done |  |

## Artist

Every High-priority artist function is done: 13 of 15 are done, 1 needs revision and 1 is not made. Artists see only artist pages: no Home, Discover, Artist, About, search, cart or My Orders, and they cannot buy. They reply to customers in Messages, including about commissions.

| Module | Function | Priority | Status | Notes |
| --- | --- | --- | --- | --- |
| Dashboard | Totals and low-stock alerts | High | Done | An artwork is low stock at 3 or fewer left. Each alert links to its edit page. |
| Dashboard | Sales chart and earnings overview | Medium | Not made | Listed as not yet built in the feature notes. |
| Artworks | My Artworks: list, publish or unpublish, edit, delete | High | Done | Artworks that have orders cannot be deleted. Unpublish them instead. |
| Artworks | Upload artwork: details, specifications, price, stock, up to 6 pictures | High | Done | Pictures are checked and re-saved in the browser, and the database and storage enforce the same rules. |
| Artworks | Edit artwork | High | Done |  |
| Orders | Incoming orders: confirm, prepare, ship, cancel | High | Done | Each action runs a database function that checks the artist owns the order. |
| Orders | Record that payment was received | High | Done | Needed because there is no online payment yet. |
| Commissions | Incoming requests: accept or decline with a note | High | Done | The customer is told in Messages. |
| Commissions | Progress updates and status (accepted, in progress, completed) | Medium | Needs revision | Same gap as the customer side: the page script commissionUpdates.js is missing. |
| Reviews | Read and filter reviews, post a public reply | Medium | Done | One reply per review. |
| Profile | Public portfolio editor: bio, story, location, specialty, links, commission availability | High | Done | This is what customers see on the artist portfolio page. |
| Profile | Flat shipping fee per order | Medium | Done | Set in the public profile. 0 means free shipping. |
| Messages | Inbox and chat with customers | High | Done |  |
| Account | Profile page and text size | Medium | Done |  |
| Header | Menu badges: new orders, reviews to answer, commission requests, low stock | Medium | Done | Counts load after the header and fail quietly. |

## Admin

Every High-priority admin function is done, but the admin side is the thinnest: 5 of 10 are done and 5 are not made, three of them Medium priority. Several of the missing screens already have database permissions, so they only need a page. Admins see only admin pages.

| Module | Function | Priority | Status | Notes |
| --- | --- | --- | --- | --- |
| Access | Admin account and separation from shopping | High | Done | The role is set with one SQL line in the database. No screen creates admins, and admins cannot buy or message. |
| Dashboard | Pending application count and user list (email, name, role) | High | Done | Read-only, 25 users per page. |
| Applications | Review seller applications, open proof documents, approve or reject | High | Done | Approving turns the customer into an artist inside a database function that only admins can run. |
| Users | Manage users: change role, suspend, delete | Medium | Not made | pages/admin/manage-users.html is an empty file. |
| Artworks | Moderate artworks: unpublish or remove | Medium | Not made | pages/admin/manage-artworks.html is an empty file. The database already lets admins delete any artwork. |
| Reviews | Remove reviews that break the rules | Medium | Not made | The database allows it. The feature notes say there is no screen yet. |
| Newsletter | View or export subscribers | Low | Not made | The database lets admins read and remove the list. No screen. |
| Reports | Sales and activity overview | Low | Not made | No admin permission on orders was found in the database files. |
| Profile | Admin profile page (name, photo, text size) | Low | Done | The shared Profile page accepts admins. |
| Security | Roles cannot be changed from the browser | High | Done | Checked by database/verify\_rls.sql. |

## Shared and system modules

The modules behind all three roles are mostly done: 6 of 8 are done and 2 need revision.

| Module | Function | Priority | Status | Notes |
| --- | --- | --- | --- | --- |
| Access control | Role-based page access (requireRole, setupPage) | High | Done | Controls navigation only. The real protection is in the database. |
| Database security | Row Level Security on every table | High | Done | database/verify\_rls.sql has the checks to run. |
| Uploads | Image checks and private storage for seller proof and commission pictures | High | Done | Only the owner and admins can open seller documents. |
| Layout | Site header and footer | High | Done | Built by siteHeader.js. components/navbar.html is empty and unused. |
| Performance | Paged lists, database filtering, indexes | Medium | Done | Lists load 12 items at a time. |
| Quality | Automated tests | Medium | Needs revision | Tests cover only Shop queries, the preview picture choice and the pager. Login, roles, cart and orders have none. |
| Documentation | Database README and feature notes | Medium | Done | README has the run order for the SQL files. |
| Cleanup | Empty and duplicate files | Low | Needs revision | Empty: navbar.html, shop/product.html, errors/404.html, admin/manage-users.html, admin/manage-artworks.html. Old copies sit in css/\_original. |

## Summary and next steps

49 of 82 functions are done, 14 need revision and 19 are not made. Ten High-priority items are open: five from the access rules and five from accessibility.

| Area | Functions | Done | Needs revision | Not made |
| --- | --- | --- | --- | --- |
| Customer | 32 | 23 | 4 | 5 |
| Artist | 15 | 13 | 1 | 1 |
| Admin | 10 | 5 | 0 | 5 |
| Shared and system | 8 | 6 | 2 | 0 |
| Access rules | 6 | 1 | 5 | 0 |
| Accessibility (all roles) | 11 | 1 | 2 | 8 |
| Total | 82 | 49 | 14 | 19 |

Do the access rules and the High-priority accessibility items first, then fix in this order:

1. Commission progress updates (Medium, customer and artist). Write js/pages/commissionUpdates.js and a service for the commission\_updates table, then link the page from My Commissions and the artist Commission Requests page.
2. About page text and the Home makers strip. Replace the placeholder text and load the makers from the database.
3. Admin moderation screens for users, artworks and reviews. The database permissions for artworks and reviews already exist, so these need pages only.
4. Tests for login, roles, cart and orders, since these are the parts a panel is most likely to probe.
5. Cleanup: fill or delete the five empty files and add a 404 page.

Write these as limitations or future work instead of claiming them: online payment, social login, the artist sales chart, account settings beyond name, photo and text size, reporting reviews, and admin newsletter and sales reports.
