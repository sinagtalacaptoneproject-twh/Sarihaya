// ============================================================
// The brain of the help chatbot. There is NO AI here: just keyword rules that come from the database
// (database/chatbot.sql). These functions only read text and score rules, so they are easy to test
// (tests/chatbot.mjs).
//
// How a message is matched to a rule
//   1. The message and every keyword are "normalized": lowercase, no accents, no punctuation.
//   2. A keyword matches when its words appear in the message, in order. "track*" (ending with *) also
//      matches tracking, tracked ... A single word of 5+ letters also matches with ONE typing mistake
//      ("paymnt" finds "payment"), but scores a little less.
//   3. Longer keywords score more ("cash on delivery" beats "delivery").
//   4. A rule is skipped if the message has one of its exclude words, or the person is not in its audience.
//   5. The rule with the highest score wins. Ties go to the higher priority, then to the earlier rule.
// ============================================================

export const AUDIENCES = ["visitor", "buyer", "artist"];

const FUZZY_WEIGHT = 0.9; // a keyword found with one typing mistake
const MIN_SCORE = 0.85; // below this nothing is answered (so one weak guess never gets shown)
const MAX_ALTERNATIVES = 2;

// " Cash on  Delivery?! " -> " cash on delivery " (spaces on both ends make whole-word checks easy)
export function normalizeText(text) {
  const clean = String(text == null ? "" : text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return clean ? " " + clean + " " : " ";
}

// Which group of rules a person belongs to.
export function getAudience(profile) {
  if (!profile) return "visitor";
  return profile.role === "artist" ? "artist" : "buyer";
}

// Turn the database keyword into something fast to check. Returns null for an unusable keyword.
export function compileKeyword(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  const wildcard = text.endsWith("*");
  const phrase = normalizeText(wildcard ? text.slice(0, -1) : text).trim();
  if (!phrase) return null;
  if (wildcard && phrase.length < 3) return null; // "a*" would match almost everything
  const words = phrase.split(" ").length;
  return {
    phrase,
    wildcard,
    words,
    weight: 1 + (words - 1) * 1.5,
    fuzzy: !wildcard && words === 1 && phrase.length >= 5,
  };
}

// Edit distance of exactly-or-less-than-one: one letter added, removed, changed, or two swapped.
export function isOneTypoAway(a, b) {
  if (a === b) return false;
  const gap = a.length - b.length;
  if (gap > 1 || gap < -1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (gap === 0) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true; // one letter changed
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); // two letters swapped
  }
  return gap === 1 ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i); // one letter added or removed
}

// Does this keyword appear in the message? Returns its score (0 when it does not).
function scoreKeyword(keyword, haystack, tokens) {
  if (keyword.wildcard) return haystack.includes(" " + keyword.phrase) ? keyword.weight : 0;
  if (haystack.includes(" " + keyword.phrase + " ")) return keyword.weight;
  if (keyword.fuzzy && tokens.some((token) => token.length >= 4 && isOneTypoAway(token, keyword.phrase))) {
    return keyword.weight * FUZZY_WEIGHT;
  }
  return 0;
}

// Compile a rule's keywords once (cached on the rule object) so typing does not redo the work.
function prepare(rule) {
  if (!rule._compiled) {
    Object.defineProperty(rule, "_compiled", {
      enumerable: false,
      value: {
        keywords: (rule.keywords || []).map(compileKeyword).filter(Boolean),
        excludes: (rule.exclude_words || []).map(compileKeyword).filter(Boolean),
      },
    });
  }
  return rule._compiled;
}

// Score one rule against a message. Returns 0 when it does not apply.
export function scoreRule(rule, haystack, tokens) {
  const { keywords, excludes } = prepare(rule);
  if (excludes.some((word) => scoreKeyword({ ...word, fuzzy: false }, haystack, tokens) > 0)) return 0;
  return keywords.reduce((sum, keyword) => sum + scoreKeyword(keyword, haystack, tokens), 0);
}

// Find the best rule for a message.
// Returns { best, alternatives }. best is null when nothing fits.
export function matchMessage(message, rules, audience) {
  const haystack = normalizeText(message);
  const tokens = haystack.trim() ? haystack.trim().split(" ") : [];
  if (tokens.length === 0) return { best: null, alternatives: [] };

  const scored = [];
  rules.forEach((rule, index) => {
    if (!rule.audiences || !rule.audiences.includes(audience)) return;
    const score = scoreRule(rule, haystack, tokens);
    if (score >= MIN_SCORE) scored.push({ rule, score, index });
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (b.rule.priority || 0) - (a.rule.priority || 0) ||
      (a.rule.sort_order || 0) - (b.rule.sort_order || 0) ||
      a.index - b.index
  );
  if (scored.length === 0) return { best: null, alternatives: [] };

  const best = scored[0];
  // "You might also mean": close runners-up that are real questions (not hello / thank you)
  const alternatives = scored
    .slice(1)
    .filter((item) => item.rule.topic_id && item.score >= Math.max(MIN_SCORE, best.score * 0.5))
    .slice(0, MAX_ALTERNATIVES)
    .map((item) => item.rule);

  return { best: best.rule, score: best.score, alternatives };
}

// ---------- Menus ----------
// Topics that have at least one question this person may see.
export function visibleTopics(topics, rules, audience) {
  return topics.filter((topic) => menuRulesForTopic(topic.id, rules, audience).length > 0);
}

// The questions listed under a topic.
export function menuRulesForTopic(topicId, rules, audience) {
  return rules.filter(
    (rule) => rule.topic_id === topicId && !rule.parent_id && rule.show_in_menu && rule.audiences.includes(audience)
  );
}

// The follow-up questions offered after a rule's answer.
export function followUpsFor(ruleId, rules, audience) {
  return rules.filter((rule) => rule.parent_id === ruleId && rule.audiences.includes(audience));
}

// ---------- Privacy ----------
// Before an unanswered question is saved, hide anything that looks like an email or a phone/card number.
export function redactPrivateDetails(text) {
  return String(text || "")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email removed]")
    .replace(/\+?\d(?:[\s().-]?\d){6,}/g, "[number removed]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}
