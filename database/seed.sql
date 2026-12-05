-- ============================================================
-- Optional TEST DATA so the buyer home has something to show.
-- Needs at least one user whose role is 'artist' in public.profiles.
-- Run in the SQL Editor. Delete the test rows later with:
--   delete from public.artworks where title like '[Sample]%';
-- ============================================================
insert into public.artworks (artist_id, title, description, price, alt_text, status)
select p.id, v.title, v.description, v.price, v.alt_text, 'published'
from (select id from public.profiles where role = 'artist' order by created_at limit 1) p
cross join (values
  ('[Sample] Sunrise Over the Rice Terraces', 'Acrylic on canvas, 40 x 60 cm.', 3500.00, 'Golden sunrise above green rice terraces'),
  ('[Sample] Jeepney Dreams', 'Watercolor on paper, 30 x 40 cm.', 2200.00, 'A colorful jeepney on a busy street'),
  ('[Sample] Bamboo Whispers', 'Ink drawing on paper, A4.', 1500.00, 'Black ink drawing of a bamboo grove')
) as v(title, description, price, alt_text);
