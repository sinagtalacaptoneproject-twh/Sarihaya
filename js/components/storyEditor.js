// Story editor and background photo, inside Manage Profile (artists only).
import { getMyStories, saveStory, deleteStory, getCover, saveCover } from "../services/storyService.js";
import { getArtistPublicUrl } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
let artist = null;
let editingId = null;
let dirty = false;
let busy = false;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, onClick) {
  const node = el("button", label, "btn btn-secondary");
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

const canLeave = () => !dirty || window.confirm("Discard the changes you haven’t saved?");

function edit(story) {
  editingId = story?.id || null;
  $("title").value = story?.title || "";
  $("body").value = story?.body || "";
  $("form-title").textContent = story ? "Edit story" : "Write a new story";
  $("form-status").textContent = "";
  dirty = false;
  $("title").focus();
}

async function load() {
  const { stories, error } = await getMyStories(artist.id);
  $("list-status").textContent = error || (stories.length ? "" : "No stories yet. Write your first one above.");
  $("story-list").replaceChildren(...stories.map((story) => {
    const item = el("li");
    const actions = el("p", "", "st-actions");
    actions.append(
      button("Edit", () => { if (canLeave()) edit(story); }),
      button("Delete", async () => {
        if (!window.confirm("Delete “" + story.title + "”? This can’t be undone.")) return;
        const result = await deleteStory(story.id);
        if (result.error) { $("list-status").textContent = result.error; return; }
        if (editingId === story.id) edit(null);
        load();
      }),
    );
    if (story.status === "published") {
      const view = el("a", "View");
      view.href = getArtistPublicUrl(artist.id) + "#story";
      actions.append(view);
    }
    item.append(el("h3", story.title), el("p", story.status === "published" ? "Published" : "Draft"), actions);
    return item;
  }));
}

$("story-form").addEventListener("input", () => { dirty = true; });
$("new-story").addEventListener("click", () => { if (canLeave()) edit(null); });
window.addEventListener("beforeunload", (event) => { if (dirty) event.preventDefault(); });

$("story-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const status = event.submitter?.value || "draft";
  const title = $("title").value.trim();
  const body = $("body").value.trim();
  if (!title || !body) { $("form-status").textContent = "Add both a title and your story."; return; }

  busy = true;
  $("form-status").textContent = "Saving...";
  const result = await saveStory(editingId, { title, body, status });
  busy = false;
  if (result.error) { $("form-status").textContent = result.error; return; }

  editingId = result.id;
  dirty = false;
  $("form-title").textContent = "Edit story";
  $("form-status").textContent = status === "published" ? "Published. Anyone can read it now." : "Saved as draft. Only you can see it.";
  load();
});

function showCover(url) {
  $("cover-preview").hidden = !url;
  $("cover-remove").hidden = !url;
  if (url) $("cover-preview").src = url;
}

async function changeCover(file) {
  $("cover-status").textContent = "Saving...";
  const result = await saveCover(artist.id, file);
  $("cover-file").value = "";
  $("cover-status").textContent = result.error || (file ? "Background photo saved." : "Background photo removed.");
  if (!result.error) showCover(result.url);
}

export function initStoryEditor(profile) {
  artist = profile;
  $("cover-file").addEventListener("change", (event) => { if (event.target.files[0]) changeCover(event.target.files[0]); });
  $("cover-remove").addEventListener("click", () => changeCover(null));
  getCover(artist.id).then(showCover);
  load();
}
