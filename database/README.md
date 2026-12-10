# Database setup

Run these files in the Supabase SQL Editor, in this order. Every file is safe to run again.

1. schema.sql
2. artworks.sql
3. storage.sql
4. artist_profiles.sql
5. user_profiles.sql
6. messages.sql
7. commissions.sql
8. seller_applications.sql
9. cart.sql
10. items.sql        (picture gallery, previews and upload safety rules)
11. orders.sql       (checkout and orders)
12. reviews.sql      (reviews and ratings)
13. newsletter.sql (footer email signup)
14. catalog.sql      (search, speed indexes and the public views: always run this LAST)

Optional: seed.sql adds three sample artworks. verify_rls.sql checks that users only see their own data.

## What protects the data

* Row Level Security is switched on for every table, and the browser can only write the columns it needs.
* Anything that must be trusted (placing an order, answering a commission, approving a seller) runs as a
  database function that checks who is asking. The browser never sends prices, totals or roles.
* Pictures: the website checks the real file type, re-saves each picture (this removes hidden location data)
  and gives it a random name. Storage only accepts JPG, PNG and WebP up to 5 MB, only into the artist's own
  folder. The database only accepts a picture row if the file really exists in that folder.
* Private files (seller proof documents, commission reference images) are in private buckets and are opened
  with short-lived links.

## Not covered by the database

* Virus or content scanning of uploads. For that, add a Supabase Edge Function that checks new files.
* Online payments (see docs/FEATURE_NOTES.md).

## Notes on the newest files

* Postal codes and "Use my current location" need no database change. The ZIP list is the file js/data/ph-postal-codes.json
  (built from PHLPost's ZIP Code Locator through the MIT-licensed @aivangogh/ph-address and phzipcodes packages;
  see scripts/build-postal-data.mjs). The location button asks the browser for the person's own position once
  and sends only the coordinates to OpenStreetMap's Nominatim to find the street. OpenStreetMap's free service is meant
  for light use (about 1 request a second); if the shop grows, switch geolocation.js to a paid geocoder.

* Saved delivery address and Philippine checks: re-run user_profiles.sql (adds the private delivery_* columns
  used to fill in checkout next time) and orders.sql (place_order now also checks the Philippine contact number
  and the postal code range). Both are safe to run again.

* catalog.sql creates the two public views (public_artworks and public_artist_profiles). If you run
  artworks.sql or artist_profiles.sql again later, run catalog.sql again afterwards.
* Pictures uploaded before small previews existed work as before. New uploads get a preview automatically.
* Sold counts and ratings are kept up to date by the database. They count from the day you run
  orders.sql and reviews.sql (older deliveries are not counted).
