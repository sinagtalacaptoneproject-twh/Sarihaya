// ============================================================
// Help chatbot data (database/chatbot.sql). The rules are read once per page and kept in memory;
// the matching itself happens in the browser (js/utils/chatMatcher.js).
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { redactPrivateDetails, AUDIENCES } from "../utils/chatMatcher.js";

// Used when a row is missing from chatbot_messages
export const DEFAULT_MESSAGES = {
  welcome: "Hello! I am the Sarihaya help assistant. Choose a topic below or type your question.",
  topic_intro: "Here is what I can help with about {topic}. Choose a question:",
  fallback: "Sorry, I do not have an answer for that yet. Try different words, or choose a topic below.",
  login_needed: "Please log in first, then I can look that up for you.",
};

let loaded = null; // the content, once it has loaded
let loading = null; // a request already on its way

const asList = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === "string") : []);

// Keep only rows that can be shown, with every field in the shape the chatbot expects.
export function cleanContent({ topics, rules, messages }) {
  const cleanRules = (rules || [])
    .filter((row) => row && row.id && typeof row.title === "string" && typeof row.answer === "string")
    .map((row) => ({
      id: row.id,
      topic_id: row.topic_id || null,
      parent_id: row.parent_id || null,
      title: row.title,
      keywords: asList(row.keywords),
      exclude_words: asList(row.exclude_words),
      answer: row.answer,
      links: Array.isArray(row.links) ? row.links : [],
      action: row.action || null,
      audiences: asList(row.audiences).filter((name) => AUDIENCES.includes(name)),
      show_in_menu: row.show_in_menu !== false,
      show_topics: row.show_topics === true,
      priority: Number(row.priority) || 0,
      sort_order: Number(row.sort_order) || 0,
    }));

  const text = { ...DEFAULT_MESSAGES };
  (messages || []).forEach((row) => {
    if (row && row.key in text && typeof row.body === "string" && row.body.trim()) text[row.key] = row.body;
  });

  return {
    topics: (topics || []).filter((row) => row && row.id && typeof row.title === "string"),
    rules: cleanRules,
    messages: text,
  };
}

// Returns { content, error }. A failed request is NOT remembered, so opening the chat again retries.
export async function loadChatbotContent() {
  if (loaded) return { content: loaded, error: null };
  if (!loading) {
    loading = Promise.all([
      supabase.from("chatbot_topics").select("id, title, sort_order").eq("is_active", true).order("sort_order"),
      supabase
        .from("chatbot_rules")
        .select("id, topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order")
        .eq("is_active", true)
        .order("sort_order")
        .limit(500),
      supabase.from("chatbot_messages").select("key, body"),
    ]).finally(() => { loading = null; });
  }

  const [topics, rules, messages] = await loading;
  const failed = topics.error || rules.error;
  if (failed) {
    console.error("Could not load the help assistant:", (topics.error || rules.error).message);
    return { content: null, error: "The help assistant can’t load right now. Please try again in a few minutes." };
  }
  loaded = cleanContent({ topics: topics.data, rules: rules.data, messages: messages.error ? [] : messages.data });
  return { content: loaded, error: null };
}

// Save a question that could not be answered (no name is saved). Failing here never bothers the person.
export async function logUnansweredQuestion(message) {
  const clean = redactPrivateDetails(message);
  if (!clean) return;
  const { error } = await supabase.rpc("log_chatbot_question", { p_message: clean });
  if (error) console.warn("Could not save the question:", error.message);
}

// For tests
export function resetChatbotCache() {
  loaded = null;
  loading = null;
}
