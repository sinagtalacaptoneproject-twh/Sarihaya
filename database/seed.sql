-- ============================================================
-- Seed data for Sarihaya
-- Make sure the 5 artist accounts exist in Supabase Auth first,
-- then replace the placeholder UUIDs below with their real user IDs.
-- ============================================================

-- 1. Promote the 5 accounts to 'artist' and set their display names
update public.profiles p
set
  role = 'artist',
  full_name = v.full_name
from (values
  ('UUID-FOR-KRISTINA-CIANO', 'Kristina Ciano'),
  ('UUID-FOR-AIKA-FERRER', 'Aika Ferrer'),
  ('UUID-FOR-ELIO-MARTINEZ', 'Elio Martinez'),
  ('UUID-FOR-AMELITO-TONG', 'Amelito Tong'),
  ('UUID-FOR-CRYSTAL-JEAN-TORRES', 'Crystal Jean Torres')
) as v(id, full_name)
where p.id::text = v.id;

-- 2. Create/update their public artist profiles
insert into public.artist_profiles (
  artist_id,
  tagline,
  bio,
  journey,
  specialty,
  open_for_commission
)
values
  (
    'UUID-FOR-KRISTINA-CIANO',
    'Ciano Handwoven Crafts — Weaves hats and baskets from native fibers.',
    'Weaves hats and baskets from native fibers, inspired by her hometown.',
    'Kristina learned traditional fiber weaving from elders in her community and turns natural abaca and buri into everyday functional art.',
    'Weaving & Textile',
    true
  ),
  (
    'UUID-FOR-AIKA-FERRER',
    'Ferrer Artisan Studio — Handwoven textures with painted wooden accents.',
    'Weaves hats and baskets from native fibers, inspired by her hometown.',
    'Aika blends handwoven textures with painted wooden accents, creating heirloom pieces built to last.',
    'Jewelry & Weaving',
    true
  ),
  (
    'UUID-FOR-ELIO-MARTINEZ',
    'Martinez Fine Folk Art — Vibrant scenes of Filipino rural life.',
    'Paints vibrant scenes of Filipino rural life alongside hand-finished woodwork.',
    'Elio paints vibrant scenes of Filipino rural life alongside hand-finished woodwork.',
    'Arts & Prints',
    true
  ),
  (
    'UUID-FOR-AMELITO-TONG',
    'Tong Native Weaves — Finely plaited native hats and baskets.',
    'Specializes in finely plaited native hats and durable household baskets.',
    'Amelito specializes in finely plaited native hats and durable household baskets.',
    'Weaving & Textile',
    true
  ),
  (
    'UUID-FOR-CRYSTAL-JEAN-TORRES',
    'Torres Craft Workshop — Hand-coiled baskets and woven home decor.',
    'Crafts hand-coiled baskets and woven home decor using sustainably harvested local fibers.',
    'Crystal crafts hand-coiled baskets and woven home decor using sustainably harvested local fibers.',
    'Weaving & Textile',
    true
  )
on conflict (artist_id) do update set
  tagline = excluded.tagline,
  bio = excluded.bio,
  journey = excluded.journey,
  specialty = excluded.specialty,
  open_for_commission = excluded.open_for_commission;

-- 3. Sample artworks (optional; delete later with:
--    delete from public.artworks where title like '[Sample]%';)
insert into public.artworks (artist_id, title, description, price, alt_text, status)
select p.id, v.title, v.description, v.price, v.alt_text, 'published'
from (select id from public.profiles where role = 'artist' order by created_at limit 1) p
cross join (values
  ('[Sample] Sunrise Over the Rice Terraces', 'Acrylic on canvas, 40 x 60 cm.', 3500.00, 'Golden sunrise above green rice terraces'),
  ('[Sample] Jeepney Dreams', 'Watercolor on paper, 30 x 40 cm.', 2200.00, 'A colorful jeepney on a busy street'),
  ('[Sample] Bamboo Whispers', 'Ink drawing on paper, A4.', 1500.00, 'Black ink drawing of a bamboo grove')
) as v(title, description, price, alt_text);

-- 4. Taxonomy starter labels (run super_admin.sql first). Mirrors the allowed artwork categories and
--    seller-application disability types. Re-running never overwrites edits (existing labels are skipped).
insert into public.system_taxonomies (type, label)
values
  ('medium', 'Painting'), ('medium', 'Drawing'), ('medium', 'Digital Art'), ('medium', 'Woodwork'),
  ('medium', 'Weaving'), ('medium', 'Jewelry'), ('medium', 'Pottery'), ('medium', 'Textile'),
  ('medium', 'Sculpture'), ('medium', 'Other'),
  ('disability', 'Visual'), ('disability', 'Hearing'), ('disability', 'Physical'), ('disability', 'Speech'),
  ('disability', 'Intellectual'), ('disability', 'Psychosocial'), ('disability', 'Learning'),
  ('disability', 'Chronic Illness'), ('disability', 'Multiple'), ('disability', 'Other')
on conflict (type, lower(label)) do nothing;