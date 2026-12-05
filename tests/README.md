# Tests

These tests check the parts of the website that do not need a browser or a real Supabase project:
how the Shop builds its database queries (filters, sorting, paging, safe search text), how the preview
picture is chosen, and how the "Show more" pager behaves.

Run them with Node 20 or newer, from the project folder:

    node tests/run.mjs

They use a fake Supabase (tests/stub-supabase.mjs), so they need no internet connection and change no data.
