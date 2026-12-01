import { toDateKey } from "./calendar.js";
import { showErrors, clearErrors } from "./form-errors.js";

const dueDateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const eventColors = ["#2f5d46", "#ad7050", "#8673a1", "#4f8197", "#9a8038"];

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

function createField(labelText, control) {
  const label = createElement("label", "form-field");
  label.append(createElement("span", null, labelText), control);
  return label;
}

function dateLabel(dateKey) {
  if (!dateKey) return "No due date";
  const [year, month, day] = dateKey.split("-").map(Number);
  return dueDateFormat.format(new Date(year, month - 1, day));
}

function isOverdue(task) {
  return !task.completed_at && task.due_date && task.due_date < toDateKey(new Date());
}

function makeEventSelect(events, name = "event_id") {
  const select = createElement("select");
  select.name = name;
  for (const event of events) {
    const option = createElement("option", null, event.name);
    option.value = event.id;
    select.append(option);
  }
  return select;
}

function makeTaskForm(events) {
  const form = createElement("form", "task-form");
  form.noValidate = true;
  const errors = createElement("ul", "form-errors");
  errors.setAttribute("role", "alert");
  errors.hidden = true;

  const title = createElement("input");
  title.name = "title";
  title.required = true;
  title.maxLength = 200;
  title.placeholder = "e.g. Book caterer";

  const event = makeEventSelect(events);
  const due = createElement("input");
  due.name = "due_date";
  due.type = "date";
  const assignee = createElement("select");
  assignee.name = "assigned_to_user_id";

  const submit = createElement("button", "button button-primary", "Add task");
  submit.type = "submit";
  form.append(errors, createField("Task", title), createField("Event", event), createField("Assign to", assignee), createField("Due date", due), submit);
  return { form, errors, title, event, due, assignee, submit };
}

function makeMembersForm(events) {
  const form = createElement("form", "task-members-form");
  form.noValidate = true;
  const errors = createElement("ul", "form-errors");
  errors.setAttribute("role", "alert");
  errors.hidden = true;
  const event = makeEventSelect(events);
  const email = createElement("input");
  email.type = "email";
  email.name = "email";
  email.required = true;
  email.placeholder = "teammate@example.com";
  const submit = createElement("button", "button button-secondary", "Add teammate");
  submit.type = "submit";
  const hint = createElement("p", "task-members-hint", "Teammates need an existing Venueflow account. Adding them gives them access to this event's tasks.");
  form.append(errors, createField("Event", event), createField("Existing account email", email), hint, submit);
  return { form, errors, event, email, submit };
}

function taskItem(task, currentUserId, onToggle, onDelete) {
  const item = createElement("li", "task-item");
  item.classList.toggle("is-overdue", isOverdue(task));
  item.classList.toggle("is-complete", Boolean(task.completed_at));

  const checkbox = createElement("input", "task-checkbox");
  checkbox.type = "checkbox";
  checkbox.checked = Boolean(task.completed_at);
  checkbox.setAttribute("aria-label", `${checkbox.checked ? "Reopen" : "Complete"} ${task.title}`);
  checkbox.addEventListener("change", () => onToggle(task, checkbox));

  const content = createElement("div", "task-item-content");
  content.append(createElement("span", "task-title", task.title));
  const meta = createElement("div", "task-item-meta");
  const eventMeta = createElement("span", "task-event-meta", task.event_name);
  eventMeta.style.setProperty("--task-event-color", eventColors[(Number(task.event_id) - 1) % eventColors.length]);
  meta.append(eventMeta, createElement("span", "task-due-date", isOverdue(task) ? `Overdue · ${dateLabel(task.due_date)}` : dateLabel(task.due_date)));
  content.append(meta);

  const assigneeLabel = task.assignee_id && Number(task.assignee_id) === currentUserId ? "You" : (task.assignee_name || "Unassigned");
  const initials = assigneeLabel === "You" ? "You" : assigneeLabel.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  const avatar = createElement("span", "task-assignee-avatar", initials || "?");
  avatar.title = `Assigned to ${assigneeLabel}`;
  avatar.setAttribute("aria-label", `Assigned to ${assigneeLabel}`);

  const remove = createElement("button", "task-delete", "×");
  remove.type = "button";
  remove.setAttribute("aria-label", `Delete task ${task.title}`);
  remove.addEventListener("click", () => onDelete(task, remove));
  item.append(checkbox, content, avatar, remove);
  return item;
}

export async function createTaskPanel(container) {
  if (!container) return;
  const currentUserId = Number(container.dataset.currentUserId);
  const listArea = container.querySelector("#task-list-area");
  const formHost = container.querySelector("#task-form-host");
  const membersHost = container.querySelector("#task-members-host");
  const allTab = container.querySelector("#all-tasks-tab");
  const assignedTab = container.querySelector("#assigned-tasks-tab");
  const openCount = container.querySelector("#task-open-count");
  const progress = container.querySelector("#task-progress");
  const progressLabel = container.querySelector("#task-progress-label");
  const progressFill = container.querySelector("#task-progress-fill");
  const taskToggle = container.querySelector("#toggle-task-form");
  const membersToggle = container.querySelector("#toggle-members-form");
  const memberResultDialog = document.getElementById("task-member-result-dialog");
  const memberResultName = document.getElementById("task-member-result-name");
  const memberResultEvent = document.getElementById("task-member-result-event");
  let activeTab = "all";
  let events = [];
  const initialTaskData = container.querySelector("#initial-task-data");
  let tasks = initialTaskData ? JSON.parse(initialTaskData.textContent) : [];
  let taskForm;
  let membersForm;
  let assigneeRequestVersion = 0;

  try {
    events = await requestJson("/api/events");
  } catch {
    events = [];
  }

  function updateProgress() {
    const completed = tasks.filter((task) => Boolean(task.completed_at)).length;
    const open = tasks.length - completed;
    openCount.textContent = `${open} open`;
    progress.hidden = tasks.length === 0;
    progressLabel.textContent = `${completed} of ${tasks.length} done`;
    progressFill.style.width = `${tasks.length ? (completed / tasks.length) * 100 : 0}%`;
  }

  function renderTasks() {
    updateProgress();
    const visibleTasks = activeTab === "assigned"
      ? tasks.filter((task) => Number(task.assignee_id) === currentUserId)
      : tasks;
    if (visibleTasks.length === 0) {
      const message = activeTab === "assigned"
        ? "No tasks are assigned to you."
        : "No tasks yet. Add one to keep event plans moving.";
      listArea.replaceChildren(createElement("p", "panel-empty task-empty", message));
      return;
    }
    const list = createElement("ul", "task-list");
    for (const task of visibleTasks) list.append(taskItem(task, currentUserId, toggleTask, removeTask));
    listArea.replaceChildren(list);
  }

  async function refreshTasks() {
    tasks = await requestJson("/api/tasks");
    renderTasks();
  }

  async function loadAssignees() {
    const requestVersion = ++assigneeRequestVersion;
    taskForm.submit.disabled = true;
    taskForm.assignee.replaceChildren();
    const members = await requestJson(`/api/events/${taskForm.event.value}/members`);
    if (requestVersion !== assigneeRequestVersion) return;
    for (const member of members) {
      const label = Number(member.id) === currentUserId ? `${member.display_name} (you)` : member.display_name;
      const option = createElement("option", null, label);
      option.value = member.id;
      taskForm.assignee.append(option);
    }
    taskForm.assignee.value = String(currentUserId);
    taskForm.submit.disabled = false;
  }

  async function toggleTask(task, checkbox) {
    checkbox.disabled = true;
    try {
      await requestJson(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ completed: checkbox.checked }) });
      await refreshTasks();
    } catch {
      checkbox.checked = !checkbox.checked;
      checkbox.disabled = false;
    }
  }

  async function removeTask(task, button) {
    if (!window.confirm(`Delete “${task.title}”?`)) return;
    button.disabled = true;
    try {
      await requestJson(`/api/tasks/${task.id}`, { method: "DELETE" });
      await refreshTasks();
    } catch {
      button.disabled = false;
    }
  }

  if (events.length > 0) {
    taskForm = makeTaskForm(events);
    formHost.append(taskForm.form);
    taskForm.event.addEventListener("change", () => loadAssignees().catch(() => {
      taskForm.assignee.replaceChildren();
      taskForm.submit.disabled = false;
    }));
    loadAssignees().catch(() => {
      taskForm.assignee.replaceChildren();
      taskForm.submit.disabled = false;
    });

    taskForm.form.addEventListener("submit", async (event) => {
      event.preventDefault();
      taskForm.submit.disabled = true;
      clearErrors(taskForm.errors);
      try {
        await requestJson("/api/tasks", {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(new FormData(taskForm.form)))
        });
        taskForm.title.value = "";
        taskForm.due.value = "";
        await refreshTasks();
      } catch (error) {
        showErrors(taskForm.errors, error.message.split("\n"));
      } finally {
        taskForm.submit.disabled = false;
      }
    });

    membersForm = makeMembersForm(events);
    membersHost.append(membersForm.form);
    membersForm.form.addEventListener("submit", async (event) => {
      event.preventDefault();
      membersForm.submit.disabled = true;
      clearErrors(membersForm.errors);
      try {
        const eventId = membersForm.event.value;
        const eventName = membersForm.event.selectedOptions[0]?.textContent?.trim() || "this event";
        const addedMember = await requestJson(`/api/events/${eventId}/members`, {
          method: "POST",
          body: JSON.stringify({ email: membersForm.email.value })
        });
        membersForm.email.value = "";
        memberResultName.textContent = addedMember.display_name || addedMember.email;
        memberResultEvent.textContent = eventName;
        memberResultDialog.showModal();
        if (taskForm.event.value === eventId) {
          await loadAssignees().catch(() => {});
        }
      } catch (error) {
        showErrors(membersForm.errors, error.message.split("\n"));
      } finally {
        membersForm.submit.disabled = false;
      }
    });

    const closeMemberResult = () => memberResultDialog.close();
    document.getElementById("close-task-member-result").addEventListener("click", closeMemberResult);
    document.getElementById("finish-task-member-result").addEventListener("click", closeMemberResult);
    memberResultDialog.addEventListener("click", (event) => {
      if (event.target === memberResultDialog) closeMemberResult();
    });
  } else {
    listArea.classList.add("has-no-events");
    taskToggle.hidden = true;
    membersToggle.hidden = true;
  }

  allTab.addEventListener("click", () => {
    activeTab = "all";
    allTab.classList.add("is-active");
    assignedTab.classList.remove("is-active");
    allTab.setAttribute("aria-selected", "true");
    assignedTab.setAttribute("aria-selected", "false");
    renderTasks();
  });
  assignedTab.addEventListener("click", () => {
    activeTab = "assigned";
    assignedTab.classList.add("is-active");
    allTab.classList.remove("is-active");
    assignedTab.setAttribute("aria-selected", "true");
    allTab.setAttribute("aria-selected", "false");
    renderTasks();
  });
  taskToggle.addEventListener("click", () => {
    const expanded = taskToggle.getAttribute("aria-expanded") === "true";
    const nextExpanded = !expanded;
    taskToggle.setAttribute("aria-expanded", String(nextExpanded));
    taskToggle.setAttribute("aria-label", nextExpanded ? "Close add task form" : "Add task");
    taskToggle.textContent = nextExpanded ? "−" : "+";
    formHost.hidden = expanded;
    if (!expanded) taskForm?.title.focus();
  });
  membersToggle.addEventListener("click", () => {
    const expanded = membersToggle.getAttribute("aria-expanded") === "true";
    membersToggle.setAttribute("aria-expanded", String(!expanded));
    membersHost.hidden = expanded;
  });
  if (events.length === 0 && tasks.length === 0) {
    listArea.replaceChildren(createElement("p", "panel-empty task-empty", "Create an event to start adding tasks."));
  } else renderTasks();
}
