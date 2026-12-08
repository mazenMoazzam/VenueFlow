import { showErrors, clearErrors } from "./form-errors.js";

const page = document.getElementById("notes-page");
const eventId = page.dataset.eventId;
const dateTime = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

const CATEGORIES = [
  ["decision", "Decision"],
  ["staff", "Staff"],
  ["food", "Food"],
  ["venue", "Venue"],
  ["vendor", "Vendor"],
  ["general", "General"]
];
const CATEGORY_LABELS = new Map(CATEGORIES);
const BULLET_PATTERN = /^\s*[-*•]\s+/;

const message = document.getElementById("notes-message");
const layout = document.getElementById("notes-layout");
const form = document.getElementById("note-form");
const formTitle = document.getElementById("note-form-title");
const formErrors = document.getElementById("note-errors");
const saveButton = document.getElementById("save-note");
const cancelButton = document.getElementById("cancel-note-edit");
const filtersHost = document.getElementById("notes-filters");
const listHost = document.getElementById("notes-list");

let notes = [];
let canEditNotes = true;
let activeFilter = new URL(window.location.href).searchParams.get("category") || "all";
let editingNoteId = null;

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  if (response.status === 204) return null;
  const body = await response.json();
  if (!response.ok) throw new Error((body.errors || ["Something went wrong."]).join("\n"));
  return body;
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// Lines starting with "-" become bullet points; other lines become paragraphs.
function renderBody(body) {
  const container = createElement("div", "note-body");
  let list = null;
  for (const line of body.split("\n")) {
    if (BULLET_PATTERN.test(line)) {
      if (!list) {
        list = createElement("ul");
        container.append(list);
      }
      list.append(createElement("li", null, line.replace(BULLET_PATTERN, "")));
    } else {
      list = null;
      if (line.trim() !== "") container.append(createElement("p", null, line));
    }
  }
  return container;
}

function noteMeta(note) {
  const created = dateTime.format(new Date(note.created_at));
  let text = `${note.author_name || "Former teammate"} · ${created}`;
  if (new Date(note.updated_at) - new Date(note.created_at) > 60 * 1000) {
    const editor = Number(note.updated_by_user_id) === Number(note.created_by_user_id) ? "" : ` by ${note.editor_name || "a former teammate"}`;
    text += ` · edited${editor} ${dateTime.format(new Date(note.updated_at))}`;
  }
  return text;
}

function noteCard(note) {
  const card = createElement("article", `note-card is-${note.category}`);
  if (Number(note.id) === editingNoteId) card.classList.add("is-editing");

  const header = createElement("div", "note-card-header");
  header.append(createElement("span", "note-category", CATEGORY_LABELS.get(note.category) || note.category));
  const actions = createElement("div", "note-card-actions");
  if (note.can_edit !== false && canEditNotes) {
    const edit = createElement("button", "note-link-button", "Edit");
    edit.type = "button";
    edit.setAttribute("aria-label", `Edit ${note.title}`);
    edit.addEventListener("click", () => startEditing(note));
    actions.append(edit);
  }
  if (note.can_delete) {
    const remove = createElement("button", "note-link-button is-danger", "Delete");
    remove.type = "button";
    remove.setAttribute("aria-label", `Delete ${note.title}`);
    remove.addEventListener("click", () => deleteNote(note, remove));
    actions.append(remove);
  }
  header.append(actions);

  card.append(header, createElement("h3", "note-title", note.title));
  if (note.body) card.append(renderBody(note.body));
  card.append(createElement("p", "note-meta", noteMeta(note)));
  return card;
}

function renderFilters() {
  const counts = new Map();
  for (const note of notes) counts.set(note.category, (counts.get(note.category) || 0) + 1);

  const buttons = [["all", "All", notes.length], ...CATEGORIES.map(([value, label]) => [value, label, counts.get(value) || 0])]
    .filter(([value, , count]) => value === "all" || count > 0 || value === activeFilter)
    .map(([value, label, count]) => {
      const button = createElement("button", "notes-filter", `${label} `);
      button.type = "button";
      button.append(createElement("span", "notes-filter-count", String(count)));
      button.setAttribute("aria-pressed", String(value === activeFilter));
      button.addEventListener("click", () => setFilter(value));
      return button;
    });
  filtersHost.replaceChildren(...buttons);
}

function renderList() {
  const visible = activeFilter === "all" ? notes : notes.filter((note) => note.category === activeFilter);
  if (visible.length === 0) {
    listHost.replaceChildren(createElement("p", "panel notes-empty",
      notes.length === 0
        ? "No notes yet. Record decisions and key details here so the whole team can find them."
        : "No notes in this category yet."));
    return;
  }
  listHost.replaceChildren(...visible.map(noteCard));
}

function render() {
  renderFilters();
  renderList();
}

function setFilter(value) {
  activeFilter = value;
  const url = new URL(window.location.href);
  if (value === "all") url.searchParams.delete("category");
  else url.searchParams.set("category", value);
  window.history.replaceState({}, "", url);
  render();
}

async function loadNotes() {
  const data = await requestJson(`/api/notes/events/${encodeURIComponent(eventId)}`);
  notes = data.notes;
  canEditNotes = data.event?.can_edit !== false;
  if (form) form.hidden = !canEditNotes;
  if (activeFilter !== "all" && !CATEGORY_LABELS.has(activeFilter)) activeFilter = "all";
  render();
}

function resetForm() {
  editingNoteId = null;
  form.reset();
  clearErrors(formErrors);
  formTitle.textContent = "Add a note";
  saveButton.textContent = "Add note";
  cancelButton.hidden = true;
}

function startEditing(note) {
  editingNoteId = Number(note.id);
  clearErrors(formErrors);
  form.elements.title.value = note.title;
  form.elements.category.value = note.category;
  form.elements.body.value = note.body || "";
  formTitle.textContent = "Edit note";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  render();
  form.scrollIntoView({ block: "nearest" });
  form.elements.title.focus();
}

async function deleteNote(note, button) {
  if (!window.confirm(`Delete “${note.title}”?`)) return;
  button.disabled = true;
  try {
    await requestJson(`/api/notes/${note.id}`, { method: "DELETE" });
    if (editingNoteId === Number(note.id)) resetForm();
    await loadNotes();
  } catch (error) {
    button.disabled = false;
    window.alert(error.message);
  }
}

form.addEventListener("submit", async (submitEvent) => {
  submitEvent.preventDefault();
  saveButton.disabled = true;
  clearErrors(formErrors);
  const values = Object.fromEntries(new FormData(form));
  try {
    if (editingNoteId) {
      await requestJson(`/api/notes/${editingNoteId}`, { method: "PATCH", body: JSON.stringify(values) });
    } else {
      await requestJson(`/api/notes/events/${encodeURIComponent(eventId)}`, { method: "POST", body: JSON.stringify(values) });
      if (activeFilter !== "all" && activeFilter !== values.category) setFilter("all");
    }
    resetForm();
    await loadNotes();
  } catch (error) {
    showErrors(formErrors, error.message.split("\n"));
  } finally {
    saveButton.disabled = false;
  }
});

cancelButton.addEventListener("click", () => {
  resetForm();
  render();
});

loadNotes()
  .then(() => {
    message.hidden = true;
    layout.hidden = false;
  })
  .catch(() => {
    message.textContent = "Unable to load notes. Please refresh the page and try again.";
  });
