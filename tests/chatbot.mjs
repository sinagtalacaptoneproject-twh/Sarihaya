// Tests for the help chatbot (no browser, no internet). Run from the project folder:  node tests/chatbot.mjs
import "./register.mjs";
import { readFileSync } from "node:fs";

const base = new URL("../js/", import.meta.url).href;
const m = await import(base + "utils/chatMatcher.js");
const svc = await import(base + "services/chatbotService.js");
const actions = await import(base + "components/chatbotActions.js");
const { ROUTES } = await import(base + "config/constants.js");
const seed = JSON.parse(readFileSync(new URL("./chatbot-seed.json", import.meta.url), "utf8"));
const sql = readFileSync(new URL("../database/chatbot.sql", import.meta.url), "utf8");

let failures = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) failures++; };

// the rules as the website receives them from the database
const content = svc.cleanContent({ topics: seed.topics, rules: seed.rules, messages: seed.messages });
const rules = content.rules;
const ask = (text, audience = "buyer") => { const r = m.matchMessage(text, rules, audience); return r.best ? r.best.title : null; };

// 1. Text handling
check("normalize: case, accents, punctuation", m.normalizeText("  Cash-on DELIVERY?!  ") === " cash on delivery ");
check("normalize: empty is safe", m.normalizeText("") === " " && m.normalizeText(null) === " ");
check("audience: visitor, buyer, artist (admin never chats)", m.getAudience(null) === "visitor" && m.getAudience({ role: "buyer" }) === "buyer" && m.getAudience({ role: "artist" }) === "artist");
check("typo helper", m.isOneTypoAway("payment", "paymnt") && m.isOneTypoAway("order", "ordre") && m.isOneTypoAway("track", "tracks") && !m.isOneTypoAway("order", "ordering") && !m.isOneTypoAway("same", "same"));
check("keyword: wildcard too short is ignored, normal one compiles", m.compileKeyword("a*") === null && m.compileKeyword("track*").wildcard === true && m.compileKeyword("   ") === null);

// 2. Scoring rules
const fake = (over) => ({ id: "x", audiences: ["buyer"], keywords: [], exclude_words: [], topic_id: "t", sort_order: 0, priority: 0, ...over });
const pick = (text, list) => { const r = m.matchMessage(text, list, "buyer"); return r.best && r.best.id; };
check("whole words only (no match inside another word)", pick("category", [fake({ id: "a", keywords: ["cat"] })]) === null);
check("wildcard matches endings", pick("I am tracking it", [fake({ id: "a", keywords: ["track*"] })]) === "a");
check("a longer phrase beats a single word", pick("pay cash on delivery", [fake({ id: "one", keywords: ["delivery"] }), fake({ id: "phrase", keywords: ["cash on delivery"] })]) === "phrase");
check("exclude words skip a rule", pick("cancel my commission", [fake({ id: "a", keywords: ["cancel*"], exclude_words: ["commission"] })]) === null);
check("audience is respected", m.matchMessage("hello", [fake({ id: "a", keywords: ["hello"], audiences: ["artist"] })], "buyer").best === null);
check("ties go to priority, then to the earlier rule", pick("help", [fake({ id: "late", keywords: ["help"], sort_order: 9 }), fake({ id: "early", keywords: ["help"], sort_order: 1 })]) === "early" && pick("help", [fake({ id: "low", keywords: ["help"], priority: -5 }), fake({ id: "high", keywords: ["help"], priority: 1, sort_order: 50 })]) === "high");
check("one typing mistake still matches a long word", pick("my paymnt", [fake({ id: "a", keywords: ["payment"] })]) === "a");
check("short words are not guessed", pick("cht", [fake({ id: "a", keywords: ["chat"] })]) === null);
check("empty or symbol-only messages match nothing", m.matchMessage("   ", rules, "buyer").best === null && m.matchMessage("???", rules, "buyer").best === null);

// 3. The real seeded questions (English, Taglish and typos)
const expect = (audience, text, title) => check(`"${text}" -> ${title}`, ask(text, audience) === title, "got: " + ask(text, audience));
expect("buyer", "How do I track my order?", "How do I track my order?");
expect("buyer", "where is my order", "How do I track my order?");
expect("buyer", "Nasaan na ang order ko?", "How do I track my order?");
expect("buyer", "what do the order statuses mean", "What do the order statuses mean?");
expect("buyer", "I received my order", "How do I confirm that I received my order?");
expect("buyer", "I want to cancel my order", "Can I cancel my order?");
expect("buyer", "cancel my commission request", "Can I cancel a commission request?");
expect("buyer", "how long will delivery take", "How long will delivery take?");
expect("buyer", "how long does approval take", "What is the status of my seller application?");
expect("buyer", "how much is the shipping fee", "How much is shipping?");
expect("buyer", "what is cash on delivery", "What payment methods can I use?");
expect("buyer", "can I use gcash", "Can I pay with GCash or a card?");
expect("buyer", "magkano ang shipping", "How much is shipping?");
expect("buyer", "my item arrived damaged", "Returns and damaged items");
expect("buyer", "I want a refund", "Returns and damaged items");
expect("buyer", "how do I request a commission", "How do I request a commission?");
expect("buyer", "check my commission request", "How do I check my commission request?");
expect("buyer", "I want to become a seller", "How do I become a seller?");
expect("buyer", "who can sell here", "Who can sell on Sarihaya?");
expect("buyer", "I forgot my password", "I forgot my password");
expect("buyer", "can't log in", "I forgot my password");
expect("buyer", "the text is too small", "How do I make the text bigger?");
expect("buyer", "how do I save my address", "How do I save my delivery address?");
expect("buyer", "who can see my phone number", "Who can see my information?");
expect("buyer", "how do I leave a review", "How do I leave a review?");
expect("buyer", "paymnt methods", "What payment methods can I use?");
expect("buyer", "where can I buy art", "How do I find artworks?");
expect("buyer", "how do I message an artist", "How do I message an artist?");
expect("buyer", "what is sarihaya", "What is Sarihaya?");
expect("buyer", "hi", "Hello");
expect("buyer", "Salamat!", "Thank you");
expect("buyer", "bye", "Goodbye");
expect("buyer", "help", "What can you help with?");
expect("buyer", "hi, how do I track my order", "How do I track my order?");
expect("visitor", "how do I sign up", "How do I create an account?");
expect("artist", "how do I add an artwork", "How do I add an artwork?");
expect("artist", "how do I set the shipping fee", "How do I set my shipping fee?");
expect("artist", "incoming orders", "How do I handle my orders?");
expect("artist", "how do I answer a commission", "How do I answer commission requests?");
expect("artist", "reply to a review", "How do I reply to a review?");
expect("buyer", "can I pay with gcash", "Can I pay with GCash or a card?");
expect("buyer", "do you accept credit cards", "Can I pay with GCash or a card?");
expect("buyer", "how can I contact the seller", "How do I message an artist?");
expect("buyer", "my order has not arrived", "How long will delivery take?");
expect("buyer", "is my address private", "Who can see my information?");
expect("buyer", "paano mag-order", "How do I buy an artwork?");
expect("buyer", "why is my order not marked as paid", "Why is my order not marked as paid?");
expect("visitor", "how do I log in", "How do I log in?");
expect("visitor", "I can't log in", "I forgot my password");
expect("artist", "how do I get paid", "How do I get paid?");
check("a buyer never gets the artist-only answer", ask("how do I add an artwork", "buyer") !== "How do I add an artwork?");
check("nonsense gets no answer", ask("asdf qwerty zxcv") === null && ask("what is the weather today") === null);

// 4. Menus
const topicsFor = (audience) => m.visibleTopics(content.topics, rules, audience).map((t) => t.title);
check("every audience sees topics", ["visitor", "buyer", "artist"].every((a) => topicsFor(a).length >= 4), JSON.stringify(topicsFor("artist")));
check("artists see selling help but not shopping help", topicsFor("artist").includes("Selling on Sarihaya") && !topicsFor("artist").includes("Shopping & payment"));
const payment = content.topics.find((t) => t.title === "Shopping & payment");
check("topic list shows only top-level questions", m.menuRulesForTopic(payment.id, rules, "buyer").every((r) => !r.parent_id && r.show_in_menu));
const methods = rules.find((r) => r.title === "What payment methods can I use?");
check("follow-up questions come from parent_id", m.followUpsFor(methods.id, rules, "buyer").length === 3);
const hello = m.matchMessage("hello", rules, "buyer").best;
check("small talk is not offered as 'you might also mean'", m.matchMessage("hello help", rules, "buyer").alternatives.every((r) => r.topic_id));

// 5. Seeded content is safe and complete
const routeNames = Object.keys(ROUTES);
const everyLink = rules.flatMap((r) => r.links.map((l) => ({ rule: r.title, ...l })));
check("every link names a real page", everyLink.every((l) => routeNames.includes(l.route)), JSON.stringify(everyLink.filter((l) => !routeNames.includes(l.route))));
check("link queries are simple", everyLink.every((l) => !l.query || /^[A-Za-z0-9=&_-]{1,60}$/.test(l.query)));
check("at most 3 links and answers under 1500 characters", rules.every((r) => r.links.length <= 3 && r.answer.length <= 1500 && r.title.length <= 100));
check("every rule has an audience, and menu rules have a topic", rules.every((r) => r.audiences.length > 0 && (r.topic_id || !r.show_in_menu || r.show_topics === false)) );
check("actions are only the two allowed ones", rules.every((r) => r.action === null || ["order_counts", "seller_status"].includes(r.action)));
check("keywords are tidy (lowercase, 40 characters or fewer)", rules.every((r) => r.keywords.every((k) => k === k.toLowerCase() && k.length <= 40)));
check("no keyword appears in two exclusive spots of the same rule", rules.every((r) => new Set(r.keywords).size === r.keywords.length));
check("messages: all four texts exist", ["welcome", "topic_intro", "fallback", "login_needed"].every((k) => content.messages[k]) && content.messages.topic_intro.includes("{topic}"));

// 6. The SQL file and the test data agree (so the tests describe what gets installed)
check("SQL contains every rule title", seed.rules.every((r) => sql.includes("'" + r.title.replace(/'/g, "''") + "'")));
check("SQL contains every keyword", seed.rules.every((r) => r.keywords.every((k) => sql.includes(k.replace(/'/g, "''")))));
check("SQL: row security is on for all four tables", ["chatbot_topics", "chatbot_rules", "chatbot_messages", "chatbot_unanswered"].every((t) => sql.includes(`alter table public.${t}`) && sql.includes("enable row level security")));
check("SQL: visitors cannot write", !/grant\s+insert[^;]*to\s+anon/i.test(sql) && !/grant\s+(insert|update|delete)[^;]*chatbot_unanswered/i.test(sql));
check("SQL: re-running never duplicates content", (sql.match(/on conflict/g) || []).length >= seed.rules.length + 2);

// 7. Privacy before saving an unanswered question
check("redact: email and phone number", m.redactPrivateDetails("mail me at juan@example.com or 0917 123 4567 please") === "mail me at [email removed] or [number removed] please");
check("redact: card number", !/\d{4}/.test(m.redactPrivateDetails("my card 4111 1111 1111 1111 is not working")));
check("redact: short numbers stay (order 12)", m.redactPrivateDetails("order 12 is late") === "order 12 is late");
check("redact: limited to 300 characters", m.redactPrivateDetails("x".repeat(500)).length === 300);

// 8. Service: loading, cleaning and logging
const stub = await import("./stub-supabase.mjs");
check("cleanContent: drops broken rows and unknown audiences", (() => {
  const out = svc.cleanContent({ topics: [{ id: "t", title: "T" }, null], rules: [null, { id: "1" }, { id: "2", title: "A", answer: "B", audiences: ["buyer", "hacker"], keywords: ["ok", 5] }], messages: [{ key: "welcome", body: "Hi" }, { key: "evil", body: "x" }] });
  return out.rules.length === 1 && out.rules[0].audiences.join() === "buyer" && out.rules[0].keywords.join() === "ok" && out.messages.welcome === "Hi" && out.messages.evil === undefined && out.topics.length === 1;
})());
svc.resetChatbotCache();
stub.setRows([]);
const loaded = await svc.loadChatbotContent();
const tables = stub.calls.map((c) => c.table);
check("service reads the three chatbot tables", ["chatbot_topics", "chatbot_rules", "chatbot_messages"].every((t) => tables.includes(t)) && loaded.error === null);
const ruleCall = stub.calls.find((c) => c.table === "chatbot_rules");
check("service only asks for active rules", ruleCall.steps.some((s) => s[0] === "eq" && s[1] === "is_active" && s[2] === true));
const before = stub.calls.length;
await svc.loadChatbotContent();
check("rules are loaded once per page", stub.calls.length === before);

// 9. Dynamic lines
check("order counts sentence", actions.describeOrderCounts({ pending: 1, toReceive: 2, toReview: 0 }) === "Right now you have 1 order pending, 2 to receive and 0 to review." && actions.describeOrderCounts({}) === "Right now you have no orders in progress.");
check("application sentences", actions.describeApplication(null).includes("not sent") && actions.describeApplication({ status: "pending" }).includes("in review") && actions.describeApplication({ status: "rejected", review_note: "blurry" }).includes("blurry"));
check("actions need a login", (await actions.runChatAction("order_counts", null)).needsLogin === true);
check("unknown actions do nothing", (await actions.runChatAction("delete_everything", { role: "buyer" })).text === "");

console.log(failures === 0 ? "\nALL CHATBOT TESTS PASSED" : "\n" + failures + " TEST(S) FAILED");
process.exit(failures === 0 ? 0 : 1);
