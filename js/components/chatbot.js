// ============================================================
// The help chatbot window (rule-based: no AI). One component, used in two places:
//   - the floating Help button on the Home page (js/components/chatLauncher.js)
//   - the Help Center sheet on the Profile page
//
//   const chat = createChatbot({ profile });   // profile is null for visitors
//   container.append(chat.element);
//   chat.start();                                // loads the rules and says hello
//
// Everything is built with textContent (never innerHTML), so text from the database cannot run code.
// The answers come from the database (database/chatbot.sql); the matching is in js/utils/chatMatcher.js.
// ============================================================
import { loadChatbotContent, logUnansweredQuestion, DEFAULT_MESSAGES } from "../services/chatbotService.js";
import { runChatAction } from "./chatbotActions.js";
import {
  getAudience,
  matchMessage,
  visibleTopics,
  menuRulesForTopic,
  followUpsFor,
} from "../utils/chatMatcher.js";
import { ROUTES } from "../config/constants.js";

const MAX_INPUT = 200;
const MAX_FOLLOW_UP_BUTTONS = 6;

// A rule's link names a page in ROUTES (never a web address), so the database cannot send people elsewhere.
export function buildLinkHref(link) {
  if (!link || typeof link.route !== "string" || typeof ROUTES[link.route] !== "string") return null;
  let href = ROUTES[link.route];
  if (typeof link.query === "string" && /^[A-Za-z0-9=&_-]{1,60}$/.test(link.query)) href += "?" + link.query;
  return href;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

let instanceCount = 0;

export function createChatbot({ profile = null } = {}) {
  const audience = getAudience(profile);
  const id = "cb" + ++instanceCount;
  let content = null;
  let started = false;
  let busy = false;

  // ---------- Layout ----------
  const root = el("div", "cb");

  const log = el("div", "cb-log");
  log.setAttribute("role", "log");
  log.setAttribute("aria-live", "off"); // the hidden status line below does the announcing
  log.setAttribute("aria-label", "Conversation with the Sarihaya help assistant");
  log.tabIndex = 0;

  const status = el("p", "visually-hidden");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const form = el("form", "cb-form");
  form.noValidate = true;
  const label = el("label", "visually-hidden", "Type your question");
  label.htmlFor = id + "-input";
  const input = el("input", "cb-input");
  input.type = "text";
  input.id = id + "-input";
  input.maxLength = MAX_INPUT;
  input.autocomplete = "off";
  input.setAttribute("enterkeyhint", "send");
  input.placeholder = "Type your question";
  const send = el("button", "cb-send", "Send");
  send.type = "submit";
  input.disabled = true; // switched on when the rules have loaded
  send.disabled = true;
  form.append(label, input, send);

  const note = el(
    "p",
    "cb-note",
    "Please do not type phone numbers, card numbers or passwords. Questions I cannot answer are saved without your name, so we can add answers."
  );

  root.append(log, status, form, note);

  // ---------- Building blocks ----------
  function scrollToEnd() {
    log.scrollTop = log.scrollHeight;
  }

  function clearOldChoices() {
    log.querySelectorAll(".cb-choices").forEach((node) => node.remove());
  }

  function addUserMessage(text) {
    const row = el("div", "cb-row cb-row--user");
    const bubble = el("p", "cb-bubble");
    bubble.append(el("span", "visually-hidden", "You: "), text);
    row.appendChild(bubble);
    log.appendChild(row);
  }

  // Adds the bot's reply. choices = [{ label, onPick }], links = rule links from the database.
  // Returns the new row (it can take keyboard focus).
  function addBotMessage(paragraphs, { links = [], choices = [] } = {}) {
    const row = el("div", "cb-row cb-row--bot");
    row.tabIndex = -1;

    const bubble = el("div", "cb-bubble");
    bubble.appendChild(el("span", "visually-hidden", "Assistant: "));
    paragraphs.filter(Boolean).forEach((text) => bubble.appendChild(el("p", "cb-text", text)));
    row.appendChild(bubble);

    const hrefs = links
      .map((link) => ({ label: typeof link.label === "string" ? link.label.slice(0, 40) : "", href: buildLinkHref(link) }))
      .filter((link) => link.label && link.href);
    if (hrefs.length) {
      const list = el("div", "cb-links");
      hrefs.forEach(({ label: text, href }) => {
        const anchor = el("a", "cb-link", text);
        anchor.href = href;
        list.appendChild(anchor);
      });
      row.appendChild(list);
    }

    if (choices.length) {
      const group = el("div", "cb-choices");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "Suggested questions");
      choices.forEach(({ heading, label: text, onPick, quiet }) => {
        if (heading) {
          group.appendChild(el("p", "cb-choices-title", heading));
          return;
        }
        const button = el("button", "cb-chip" + (quiet ? " cb-chip--quiet" : ""), text);
        button.type = "button";
        button.addEventListener("click", () => onPick(text));
        group.appendChild(button);
      });
      row.appendChild(group);
    }

    log.appendChild(row);
    scrollToEnd();

    const spoken = paragraphs.filter(Boolean).join(" ");
    status.textContent = "";
    const count = choices.filter((choice) => !choice.heading).length;
    status.textContent = "Assistant: " + spoken + (count ? " " + count + " suggested questions follow." : "");
    return row;
  }

  // ---------- Conversation steps ----------
  function topicChoices() {
    return visibleTopics(content.topics, content.rules, audience).map((topic) => ({
      label: topic.title,
      onPick: () => pickTopic(topic),
    }));
  }

  const moreTopics = () => ({ label: "Other topics", quiet: true, onPick: () => pickTopicList("Other topics") });

  function pickTopicList(userText) {
    addUserMessage(userText);
    clearOldChoices();
    focusRow(addBotMessage(["Choose a topic:"], { choices: topicChoices() }));
  }

  function pickTopic(topic) {
    addUserMessage(topic.title);
    clearOldChoices();
    const questions = menuRulesForTopic(topic.id, content.rules, audience).map((rule) => ({
      label: rule.title,
      onPick: () => pickRule(rule, rule.title),
    }));
    const intro = content.messages.topic_intro.replace("{topic}", topic.title);
    focusRow(addBotMessage([intro], { choices: [...questions, moreTopics()] }));
  }

  async function showRule(rule, alternatives = []) {
    const paragraphs = [rule.answer];
    let links = rule.links;

    if (rule.action) {
      const result = await runChatAction(rule.action, profile);
      if (result.needsLogin) {
        paragraphs.push(content.messages.login_needed);
        links = [{ label: "Log in", route: "login" }, ...links];
      } else if (result.error) {
        paragraphs.push(result.error);
      } else if (result.text) {
        paragraphs.push(result.text);
      }
    }

    const choices = [];
    followUpsFor(rule.id, content.rules, audience)
      .slice(0, MAX_FOLLOW_UP_BUTTONS)
      .forEach((next) => choices.push({ label: next.title, onPick: () => pickRule(next, next.title) }));
    if (alternatives.length) {
      choices.push({ heading: "You might also mean:" });
      alternatives.forEach((other) => choices.push({ label: other.title, onPick: () => pickRule(other, other.title) }));
    }
    // Hello / thank you / help show the topic buttons straight away
    if (rule.show_topics) choices.push(...topicChoices());
    else choices.push(moreTopics());

    return addBotMessage(paragraphs, { links: links.slice(0, 3), choices });
  }

  async function pickRule(rule, userText) {
    if (busy) return;
    busy = true;
    addUserMessage(userText);
    clearOldChoices();
    try {
      focusRow(await showRule(rule));
    } finally {
      busy = false;
    }
  }

  function focusRow(row) {
    row.focus({ preventScroll: true });
  }

  async function handleTyped(text) {
    if (busy) return;
    busy = true;
    addUserMessage(text);
    clearOldChoices();
    try {
      const { best, alternatives } = matchMessage(text, content.rules, audience);
      if (!best) {
        addBotMessage([content.messages.fallback], { choices: topicChoices() });
        logUnansweredQuestion(text); // no name is saved
        return;
      }

      await showRule(best, alternatives); // the cursor stays in the text box, ready for the next question
    } finally {
      busy = false;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || !content) return;
    input.value = "";
    handleTyped(text);
  });

  // ---------- Starting ----------
  async function start() {
    if (started) return;
    started = true;

    const loading = el("p", "cb-loading", "Loading help…");
    log.appendChild(loading);

    const result = await loadChatbotContent();
    loading.remove();

    if (result.error) {
      started = false; // opening the chat again tries again
      addBotMessage([result.error], {
        links: [{ label: "Open Messages", route: "inbox" }, { label: "About Sarihaya", route: "about" }],
      });
      return;
    }

    content = result.content;
    input.disabled = false;
    send.disabled = false;
    addBotMessage([content.messages.welcome || DEFAULT_MESSAGES.welcome], { choices: topicChoices() });
  }

  return {
    element: root,
    start,
    focusInput: () => input.focus(),
  };
}
