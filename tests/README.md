# Database setup

Run these files in the Supabase SQL Editor, in this order. Every file is safe to run again.

1. schema.sql
2. artworks.sql
3. storage.sql
4. artist_profiles.sql
5. user_profiles.sql
6. messages.sql
7. commissions.sql
7b. message_features.sql  (replies and pictures in Messages; run after commissions.sql)
8. seller_applications.sql
9. cart.sql
10. items.sql        (picture gallery, previews and upload safety rules)
11. orders.sql       (checkout and orders)
12. reviews.sql      (reviews and ratings)
13. newsletter.sql (footer email signup)
14. chatbot.sql      (help chatbot: topics, answers and keywords; needs schema.sql for admin checks)
15. catalog.sql      (search, speed indexes and the public views: always run this LAST)

For artwork options (choosing between the pictures after the cover), run variants.sql after orders.sql.

Super admin role (can also make and remove admins): run super_admin.sql after admin_tools.sql.

For artist stories and background photos, run admin_tools.sql and then stories.sql.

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

* Saved delivery address and Philippine checks: re-run user_profiles.sql (adds the private delivery_* columns
  used to fill in checkout next time) and orders.sql (place_order now also checks the Philippine contact number
  and the postal code range). Both are safe to run again.

* catalog.sql creates the two public views (public_artworks and public_artist_profiles). If you run
  artworks.sql or artist_profiles.sql again later, run catalog.sql again afterwards.
* Pictures uploaded before small previews existed work as before. New uploads get a preview automatically.
* Sold counts and ratings are kept up to date by the database. They count from the day you run
  orders.sql and reviews.sql (older deliveries are not counted).

## Help chatbot (rule-based, no AI)

* chatbot.sql creates the chatbot tables and fills them with starting answers. Re-running it never overwrites
  answers you have edited.
* To add or change an answer, sign in as an admin and use Supabase Table Editor -> chatbot_rules. The website
  picks the change up the next time the chat is opened. No code change is needed.
* Each rule has keywords (see the tips at the top of chatbot.sql), the answer text, up to 3 page links, and who
  sees it (visitor, buyer, artist). Rules with a parent_id are the follow-up buttons shown after the parent's answer.
* Questions the bot could not answer are saved (without any name) in chatbot_unanswered. Check them now and then
  and add answers for the common ones:
  select message, count(*) from public.chatbot_unanswered group by message order by count(*) desc;
* Check the seeded answers about returns, delivery time and contacting Sarihaya. They describe what the app does
  today, so replace them with your real policy and contact details.