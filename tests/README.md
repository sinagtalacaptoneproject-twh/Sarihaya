# Tests

These tests check the parts of the website that do not need a browser or a real Supabase project:
how the Shop builds its database queries (filters, sorting, paging, safe search text), how the preview
picture is chosen, and how the "Show more" pager behaves.

Run them with Node 20 or newer, from the project folder:

    node tests/run.mjs

They use a fake Supabase (tests/stub-supabase.mjs), so they need no internet connection and change no data.

## Help chatbot tests

    node tests/chatbot.mjs

Checks the keyword matcher (typos, phrases, exclude words, audiences), a list of real questions against the
starting answers (tests/chatbot-seed.json, which matches database/chatbot.sql), that every link stays inside the
site, the privacy clean-up before an unanswered question is saved, and the service that loads the rules.
