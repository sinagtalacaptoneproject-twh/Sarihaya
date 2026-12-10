# Sarihaya Admin Portal: Required Features

Based on Sarihaya-main (11).zip and the Sarihaya Role Documentation. An admin does not shop, sell or browse. They keep the platform safe and running, so Home, Discover, Artists and About are not needed.

## Current admin state

- `pages/admin/dashboard.html` and `js/pages/adminDashboard.js` are a copy of the **Artist Dashboard**. The title says "Artist Dashboard", the script only allows `ROLES.ARTIST`, and it has no pending-application count or user list. The Role Documentation marks this as Done, but the code does not match, so an admin cannot open it right now.
- `css/pages/admin.css` is empty.
- `manage-users.html` and `manage-artworks.html` are empty files.
- `siteHeader.js` still shows Home, Discover, Artist and About to admins, then adds the two admin links.
- `ROLE_HOME` in `constants.js` sends admins to Home after login.

## Required admin features

### 1. Access and security (High)

- Admin-only pages. Customers and artists are redirected away.
- Login lands on the Admin Dashboard, and the logo links there.
- The role is set by SQL only, so nobody can become admin from the browser. `is_admin()` and the RLS checks already cover this.
- Log out.

### 2. Admin menu (High)

- Only: Admin Dashboard, Seller Applications, Manage Users, Manage Artworks, Manage Reviews.
- Remove Home, Discover, Artist, About, search, cart and the storefront footer links.
- Profile and Log out go in the account menu, as with the artist.

### 3. Admin Dashboard (High)

- Count of pending seller applications, linking to the review page.
- Platform totals: users, artists, artworks.
- User list (email, name, role), paged.
- Shortcuts to the other admin pages.

### 4. Seller Applications (High, already built)

- List pending applications.
- Open the PWD proof and sample works through temporary links.
- Approve or reject. Approving turns the customer into an artist.

### 5. Manage Users (Medium, not built)

- Search and filter users by role.
- View the user's details.
- Suspend or reactivate an account.

Role changes and user deletion are risky, and accounts with orders cannot be deleted anyway. Keep role changes limited to approving applications, and suspend instead of delete. Suspending needs a new column and policy, because there is no suspend field in the database yet.

### 6. Manage Artworks (Medium, not built)

- List all artworks, including drafts, with artist and status.
- Unpublish or remove artworks that break the rules.
- The database already lets admins read and delete any artwork, so this needs a page only. Unpublishing needs a small admin policy.

### 7. Manage Reviews (Medium, not built)

- List reviews and remove ones that break the rules.
- The database already allows it (`Admins can delete any review`), so this needs a page only.

### 8. Admin Profile (Low, already built)

- Name, photo and text size on the shared Profile page.

## Not necessary for admin

- Home, Discover, Artists, About, artist portfolios and artwork detail pages.
- Cart, checkout, orders, commissions and Messages. The docs already say admins cannot shop or message.
- Newsletter list and sales reports. Both are Low priority, so write them as future work.

## Suggested build order

1. Fix the access rules: admin menu, login landing and storefront redirect.
2. Rebuild the Admin Dashboard properly (right now it is the artist one).
3. Manage Users, then Manage Artworks and Manage Reviews.
