import { showErrors, clearErrors } from "./form-errors.js";
import { AUDIENCE_LABELS, formatTimeRange, enhanceScheduleList } from "./schedule-format.js";

const page = document.getElementById("schedule-page");
const eventId = page.dataset.eventId;
const canEdit = page.dataset.canEdit === "true";

// "Attendees" and "Staff" show what each group sees: their own items plus the ones for everyone.
const FILTERS = [
  ["all", "Full schedule", () => true],
  ["attendees", "Attendees", (item) => item.audience !== "staff"],
  ["staff", "Staff", (item) => item.audience !== "attendees"]
];

const message = document.getElementById("schedule-message");
const layout = document.getElementById("schedule-layout");
const form = document.getElementById("schedule-form");
const formTitle = document.getElementById("schedule-form-title");
const formErrors = document.getElementById("schedule-errors");
const saveButton = document.getElementById("save-schedule-item");
const cancelButton = document.getElementById("cancel-schedule-edit");
const filtersHost = document.getElementById("schedule-filters");
const listHost = document.getElementById("schedule-list-panel");

let schedule = { event: null, items: [] };
let editingItemId = null;
let activeFilter = new URL(window.location.href).searchParams.get("for") || "all";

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

function toLocalInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function toIsoOrEmpty(localDateTime) {
  return localDateTime ? new Date(localDateTime).toISOString() : "";
}

function scheduleEntry(item) {
  const entry = createElement("li", `schedule-entry is-${item.audience}`);
  entry.dataset.startsAt = item.starts_at;
  entry.dataset.endsAt = item.ends_at || "";
  if (Number(item.id) === editingItemId) entry.classList.add("is-editing");

  entry.append(createElement("span", "schedule-time", formatTimeRange(item.starts_at, item.ends_at)));
  const body = createElement("div", "schedule-entry-body");
  const heading = createElement("div", "schedule-entry-heading");
  heading.append(
    createElement("strong", "schedule-title", item.title),
    createElement("span", `schedule-audience is-${item.audience}`, AUDIENCE_LABELS[item.audience])
  );
  body.append(heading);
  if (item.location) body.append(createElement("span", "schedule-location", item.location));
  if (item.details) body.append(createElement("p", "schedule-details", item.details));
  entry.append(body);

  if (canEdit) {
    const actions = createElement("div", "schedule-entry-actions");
    const edit = createElement("button", "schedule-link-button", "Edit");
    edit.type = "button";
    edit.setAttribute("aria-label", `Edit ${item.title}`);
    edit.addEventListener("click", () => startEditing(item));
    const remove = createElement("button", "schedule-link-button is-danger", "Delete");
    remove.type = "button";
    remove.setAttribute("aria-label", `Delete ${item.title}`);
    remove.addEventListener("click", () => deleteItem(item, remove));
    actions.append(edit, remove);
    entry.append(actions);
  }
  return entry;
}

function renderFilters() {
  filtersHost.replaceChildren(...FILTERS.map(([value, label, matches]) => {
    const button = createElement("button", "schedule-filter", `${label} `);
    button.type = "button";
    button.append(createElement("span", "schedule-filter-count", String(schedule.items.filter(matches).length)));
    button.setAttribute("aria-pressed", String(value === activeFilter));
    button.addEventListener("click", () => setFilter(value));
    return button;
  }));
}

function renderList() {
  const [, , matches] = FILTERS.find(([value]) => value === activeFilter);
  const visible = schedule.items.filter(matches);

  if (visible.length === 0) {
    listHost.replaceChildren(createElement("p", "panel-empty",
      schedule.items.length === 0
        ? (canEdit ? "No schedule yet. Add the first item, like \"Doors open\" or \"Staff arrive\"." : "No schedule yet.")
        : "Nothing on the schedule for this group yet."));
    return;
  }

  const list = createElement("ol", "schedule-list");
  list.append(...visible.map(scheduleEntry));
  enhanceScheduleList(list);
  const parts = [list];
  if (activeFilter === "attendees") {
    parts.unshift(createElement("p", "schedule-filter-note", "This is what guests see on their RSVP page."));
  }
  listHost.replaceChildren(...parts);
}

function render() {
  renderFilters();
  renderList();
}

function setFilter(value) {
  activeFilter = value;
  const url = new URL(window.location.href);
  if (value === "all") url.searchParams.delete("for");
  else url.searchParams.set("for", value);
  window.history.replaceState({}, "", url);
  render();
}

// New items start where the last one ends, so building a run-of-show is quick.
function suggestedStart() {
  const last = schedule.items[schedule.items.length - 1];
  if (last) return last.ends_at || last.starts_at;
  return schedule.event.starts_at;
}

function resetForm() {
  if (!form) return;
  editingItemId = null;
  form.reset();
  clearErrors(formErrors);
  form.elements.starts_at.value = toLocalInputValue(suggestedStart());
  formTitle.textContent = "Add to schedule";
  saveButton.textContent = "Add item";
  cancelButton.hidden = true;
}

function startEditing(item) {
  editingItemId = Number(item.id);
  clearErrors(formErrors);
  form.elements.title.value = item.title;
  form.elements.starts_at.value = toLocalInputValue(item.starts_at);
  form.elements.ends_at.value = toLocalInputValue(item.ends_at);
  form.elements.audience.value = item.audience;
  form.elements.location.value = item.location || "";
  form.elements.details.value = item.details || "";
  formTitle.textContent = "Edit schedule item";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  render();
  form.scrollIntoView({ block: "nearest" });
  form.elements.title.focus();
}

async function deleteItem(item, button) {
  if (!window.confirm(`Remove “${item.title}” from the schedule?`)) return;
  button.disabled = true;
  try {
    await requestJson(`/api/schedule/${item.id}`, { method: "DELETE" });
    const wasEditing = editingItemId === Number(item.id);
    await loadSchedule();
    if (wasEditing) resetForm();
  } catch (error) {
    button.disabled = false;
    window.alert(error.message);
  }
}

async function loadSchedule() {
  schedule = await requestJson(`/api/schedule/events/${encodeURIComponent(eventId)}`);
  if (!FILTERS.some(([value]) => value === activeFilter)) activeFilter = "all";
  render();
}

if (form) {
  form.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    saveButton.disabled = true;
    clearErrors(formErrors);
    const values = Object.fromEntries(new FormData(form));
    values.starts_at = toIsoOrEmpty(values.starts_at);
    values.ends_at = toIsoOrEmpty(values.ends_at);
    try {
      if (editingItemId) {
        await requestJson(`/api/schedule/${editingItemId}`, { method: "PATCH", body: JSON.stringify(values) });
      } else {
        await requestJson(`/api/schedule/events/${encodeURIComponent(eventId)}`, { method: "POST", body: JSON.stringify(values) });
      }
      editingItemId = null;
      await loadSchedule();
      resetForm();
      form.elements.title.focus();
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
}

loadSchedule()
  .then(() => {
    resetForm();
    message.hidden = true;
    layout.hidden = false;
  })
  .catch(() => {
    message.textContent = "Unable to load the schedule. Please refresh the page and try again.";
  });
