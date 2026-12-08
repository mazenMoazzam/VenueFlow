import { toDateKey } from "./calendar.js";
import { showErrors, clearErrors } from "./form-errors.js";

const dueDateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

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

export function isOverdue(task) {
  return !task.completed_at && task.due_date && task.due_date < toDateKey(new Date());
}

export function dueDateText(task) {
  return isOverdue(task) ? `Overdue · ${dateLabel(task.due_date)}` : dateLabel(task.due_date);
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
  const form = createElement("form", "panel event-form task-create-form");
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

  const actions = createElement("div", "form-actions");
  const cancel = createElement("button", "button button-secondary", "Cancel");
  cancel.type = "button";
  const submit = createElement("button", "button button-primary", "Create task");
  submit.type = "submit";
  actions.append(cancel, submit);
  form.append(errors, createField("Task", title), createField("Event", event), createField("Assign to", assignee), createField("Due date (optional)", due), actions);
  return { form, errors, title, event, due, assignee, submit, cancel };
}

function makeRoleSelect(selectedRole = "editor", label = "Permission") {
  const select = createElement("select");
  select.name = "role";
  select.setAttribute("aria-label", label);
  for (const [value, text] of [["editor", "Editor"], ["viewer", "Viewer"]]) {
    const option = createElement("option", null, text);
    option.value = value;
    if (value === selectedRole) option.selected = true;
    select.append(option);
  }
  return select;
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
  const role = makeRoleSelect("editor", "Teammate permission");
  const submit = createElement("button", "button button-secondary", "Add teammate");
  submit.type = "submit";
  const hint = createElement("p", "task-members-hint", "Teammates need an existing Venueflow account. Editors can edit event details, tasks, budget, notes, and floor plans; viewers have read-only access.");
  const emailField = createField("Existing account email", email);
  const roleField = createField("Access level", role);
  form.append(errors, createField("Event", event), emailField, roleField, hint, submit);
  return { form, errors, event, email, emailField, role, roleField, hint, submit };
}

function makeEventMemberItem(member, onRemove, onRoleChange, canManage) {
  const item = createElement("li", "task-member-item");
  const identity = createElement("div", "task-member-identity");
  identity.append(createElement("strong", "task-member-name", member.display_name));
  identity.append(createElement("span", "task-member-email", member.email));
  if (member.is_owner) {
    identity.append(createElement("span", "task-member-owner", "Event owner"));
  } else if (!canManage) {
    identity.append(createElement("span", "task-member-owner", member.role === "viewer" ? "Viewer" : "Editor"));
  }
  item.append(identity);

  if (canManage && !member.is_owner) {
    const roleSelect = makeRoleSelect(member.role === "viewer" ? "viewer" : "editor", `Permission for ${member.display_name}`);
    roleSelect.addEventListener("change", () => onRoleChange(member, roleSelect));
    item.append(roleSelect);
    const remove = createElement("button", "task-member-remove", "Remove");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${member.display_name} from this event`);
    remove.addEventListener("click", () => onRemove(member, remove));
    item.append(remove);
  }
  return item;
}

function taskItem(task, currentUserId, onToggle, onEdit) {
  const item = createElement("li", "task-item");
  item.classList.toggle("is-overdue", isOverdue(task));
  item.classList.toggle("is-complete", Boolean(task.completed_at));

  const checkbox = createElement("input", "task-checkbox");
  checkbox.type = "checkbox";
  checkbox.checked = Boolean(task.completed_at);
  checkbox.setAttribute("aria-label", `${checkbox.checked ? "Reopen" : "Complete"} ${task.title}`);
  checkbox.addEventListener("change", () => onToggle(task, checkbox));

  const content = createElement("button", "task-item-content task-open-edit");
  content.type = "button";
  content.setAttribute("aria-label", `Edit task ${task.title}`);
  content.setAttribute("aria-haspopup", "dialog");
  content.addEventListener("click", () => onEdit(task, content));
  content.append(createElement("span", "task-title", task.title));
  const meta = createElement("span", "task-item-meta");
  const eventMeta = createElement("span", `task-event-meta task-event-color-${(Number(task.event_id) - 1) % 5}`, task.event_name);
  meta.append(eventMeta, createElement("span", "task-due-date", dueDateText(task)));
  content.append(meta);

  const assigneeLabel = task.assignee_id && Number(task.assignee_id) === currentUserId ? "You" : (task.assignee_name || "Unassigned");
  const initials = assigneeLabel === "You" ? "You" : assigneeLabel.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  const avatar = createElement("span", "task-assignee-avatar", initials || "?");
  avatar.title = `Assigned to ${assigneeLabel}`;
  avatar.setAttribute("aria-label", `Assigned to ${assigneeLabel}`);

  item.append(checkbox, content, avatar);
  item.addEventListener("click", (event) => {
    if (!event.target.closest(".task-checkbox, .task-open-edit")) onEdit(task, content);
  });
  return item;
}

export async function createTaskPanel(container) {
  if (!container) return;
  const currentUserId = Number(container.dataset.currentUserId);
  const listArea = container.querySelector("#task-list-area");
  const formHost = document.getElementById("task-form-host");
  const createDialog = document.getElementById("task-create-dialog");
  const membersHost = container.querySelector("#task-members-host");
  const allTab = container.querySelector("#all-tasks-tab");
  const assignedTab = container.querySelector("#assigned-tasks-tab");
  const teammatesTab = container.querySelector("#event-teammates-tab");
  const openCount = container.querySelector("#task-open-count");
  const createTaskButton = container.querySelector("#open-task-create");
  const memberResultDialog = document.getElementById("task-member-result-dialog");
  const memberResultName = document.getElementById("task-member-result-name");
  const memberResultEvent = document.getElementById("task-member-result-event");
  const editDialog = document.getElementById("task-edit-dialog");
  const editForm = document.getElementById("task-edit-form");
  const editErrors = document.getElementById("task-edit-errors");
  const editTitle = editForm.elements.namedItem("title");
  const editEvent = editForm.elements.namedItem("event_id");
  const editAssignee = editForm.elements.namedItem("assigned_to_user_id");
  const editDue = editForm.elements.namedItem("due_date");
  const editCompleted = editForm.elements.namedItem("completed");
  const editSubmit = editForm.querySelector('[type="submit"]');
  const editDialogTitle = document.getElementById("task-edit-title");
  const deleteConfirm = document.getElementById("task-delete-confirm");
  const deleteDescription = document.getElementById("task-delete-description");
  const deleteErrors = document.getElementById("task-delete-errors");
  const confirmDeleteButton = document.getElementById("confirm-task-delete");
  let activeTab = "all";
  let events = [];
  const initialTaskData = container.querySelector("#initial-task-data");
  let tasks = initialTaskData ? JSON.parse(initialTaskData.textContent) : [];
  let taskForm;
  let membersForm;
  let membersList;
  let assigneeRequestVersion = 0;
  let editAssigneeRequestVersion = 0;
  let editingTask = null;
  let editTrigger = null;

  try {
    events = await requestJson("/api/events");
  } catch {
    events = [];
  }

  function updateOpenCount() {
    const open = tasks.filter((task) => !task.completed_at).length;
    openCount.textContent = `${open} open`;
  }

  function renderTasks() {
    updateOpenCount();
    document.dispatchEvent(new CustomEvent("venueflow:tasks-changed", { detail: tasks }));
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
    for (const task of visibleTasks) list.append(taskItem(task, currentUserId, toggleTask, openEditTask));
    listArea.replaceChildren(list);
  }

  function activateTab(tab) {
    activeTab = tab;
    const selectedTab = tab === "all" ? allTab : tab === "assigned" ? assignedTab : teammatesTab;
    for (const candidate of [allTab, assignedTab, teammatesTab]) {
      const selected = candidate === selectedTab;
      candidate.classList.toggle("is-active", selected);
      candidate.setAttribute("aria-selected", String(selected));
    }
    if (tab !== "teammates") listArea.setAttribute("aria-labelledby", selectedTab.id);
    listArea.hidden = tab === "teammates";
    membersHost.hidden = tab !== "teammates";
    if (tab !== "teammates") renderTasks();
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

  async function loadEditAssignees(preferredId = "") {
    const requestVersion = ++editAssigneeRequestVersion;
    editSubmit.disabled = true;
    editAssignee.replaceChildren(createElement("option", null, "Loading teammates…"));
    try {
      const members = await requestJson(`/api/events/${editEvent.value}/members`);
      if (requestVersion !== editAssigneeRequestVersion || !editDialog.open) return;
      const unassigned = createElement("option", null, "Unassigned");
      unassigned.value = "";
      editAssignee.replaceChildren(unassigned);
      for (const member of members) {
        const label = Number(member.id) === currentUserId ? `${member.display_name} (you)` : member.display_name;
        const option = createElement("option", null, label);
        option.value = member.id;
        editAssignee.append(option);
      }
      editAssignee.value = preferredId;
      if (editAssignee.selectedIndex < 0) editAssignee.value = "";
      editSubmit.disabled = false;
    } catch (error) {
      if (requestVersion === editAssigneeRequestVersion && editDialog.open) {
        showErrors(editErrors, [error.message]);
      }
    }
  }

  function openEditTask(task, trigger) {
    editingTask = task;
    editTrigger = trigger;
    editDialogTitle.textContent = "Edit task";
    editForm.hidden = false;
    deleteConfirm.hidden = true;
    clearErrors(editErrors);
    clearErrors(deleteErrors);
    editForm.reset();
    editTitle.value = task.title;
    const eventOptions = makeEventSelect(events);
    if (!events.some((event) => String(event.id) === String(task.event_id))) {
      const currentEvent = createElement("option", null, task.event_name);
      currentEvent.value = task.event_id;
      eventOptions.append(currentEvent);
    }
    editEvent.replaceChildren(...eventOptions.options);
    editEvent.value = String(task.event_id);
    editDue.value = task.due_date || "";
    editCompleted.checked = Boolean(task.completed_at);
    editDialog.showModal();
    loadEditAssignees(task.assigned_to_user_id == null ? "" : String(task.assigned_to_user_id));
    editTitle.focus();
  }

  function closeEditTask() {
    editDialog.close();
  }

  editEvent.addEventListener("change", () => {
    clearErrors(editErrors);
    loadEditAssignees("");
  });
  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!editingTask) return;
    editSubmit.disabled = true;
    clearErrors(editErrors);
    try {
      await requestJson(`/api/tasks/${editingTask.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle.value,
          event_id: editEvent.value,
          assigned_to_user_id: editAssignee.value,
          due_date: editDue.value,
          completed: editCompleted.checked
        })
      });
      closeEditTask();
      await refreshTasks();
    } catch (error) {
      showErrors(editErrors, error.message.split("\n"));
    } finally {
      editSubmit.disabled = false;
    }
  });
  document.getElementById("close-task-edit").addEventListener("click", closeEditTask);
  document.getElementById("cancel-task-edit").addEventListener("click", closeEditTask);
  document.getElementById("show-task-delete").addEventListener("click", () => {
    if (!editingTask) return;
    editDialogTitle.textContent = "Delete task";
    deleteDescription.textContent = `Delete “${editingTask.title}”? This cannot be undone.`;
    clearErrors(deleteErrors);
    editForm.hidden = true;
    deleteConfirm.hidden = false;
    document.getElementById("keep-task").focus();
  });
  document.getElementById("keep-task").addEventListener("click", () => {
    editDialogTitle.textContent = "Edit task";
    deleteConfirm.hidden = true;
    editForm.hidden = false;
    document.getElementById("show-task-delete").focus();
  });
  confirmDeleteButton.addEventListener("click", async () => {
    if (!editingTask) return;
    confirmDeleteButton.disabled = true;
    clearErrors(deleteErrors);
    try {
      await requestJson(`/api/tasks/${editingTask.id}`, { method: "DELETE" });
      closeEditTask();
      try {
        await refreshTasks();
      } catch {
        window.location.reload();
      }
    } catch (error) {
      showErrors(deleteErrors, error.message.split("\n"));
    } finally {
      confirmDeleteButton.disabled = false;
    }
  });
  editDialog.addEventListener("click", (event) => {
    if (event.target === editDialog) closeEditTask();
  });
  editDialog.addEventListener("close", () => {
    ++editAssigneeRequestVersion;
    editingTask = null;
    if (editTrigger?.isConnected) editTrigger.focus();
    editTrigger = null;
  });

  function canManageSelectedEvent() {
    const selected = events.find((event) => String(event.id) === membersForm.event.value);
    return Boolean(selected?.is_owner);
  }

  async function loadEventMembers() {
    const canManage = canManageSelectedEvent();
    membersForm.emailField.hidden = !canManage;
    membersForm.roleField.hidden = !canManage;
    membersForm.submit.hidden = !canManage;
    membersForm.hint.textContent = canManage
      ? "Teammates need an existing Venueflow account. Editors can edit event details, tasks, budget, notes, and floor plans; viewers have read-only access."
      : "Only the event owner can add, remove, or change teammate permissions.";
    clearErrors(membersForm.errors);
    membersList.replaceChildren(createElement("p", "task-members-loading", "Loading event teammates…"));
    try {
      const members = await requestJson(`/api/events/${membersForm.event.value}/members`);
      const heading = createElement("h3", "task-members-list-title", "People on this event");
      if (members.length === 0) {
        membersList.replaceChildren(heading, createElement("p", "task-members-empty", "No teammates added yet."));
        return;
      }
      const list = createElement("ul", "task-member-list");
      for (const member of members) list.append(makeEventMemberItem(member, removeEventMember, updateMemberRole, canManage));
      membersList.replaceChildren(heading, list);
    } catch (error) {
      membersList.replaceChildren(createElement("p", "task-members-error", error.message));
    }
  }

  async function updateMemberRole(member, select) {
    const eventId = membersForm.event.value;
    select.disabled = true;
    try {
      await requestJson(`/api/events/${eventId}/members/${member.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role: select.value })
      });
      await loadEventMembers();
    } catch (error) {
      select.disabled = false;
      membersList.replaceChildren(createElement("p", "task-members-error", error.message));
    }
  }

  async function removeEventMember(member, button) {
    const eventId = membersForm.event.value;
    const eventName = membersForm.event.selectedOptions[0]?.textContent?.trim() || "this event";
    if (!window.confirm(`Remove ${member.display_name} from ${eventName}? Their assigned tasks for this event will become unassigned.`)) return;
    button.disabled = true;
    try {
      await requestJson(`/api/events/${eventId}/members/${member.id}`, { method: "DELETE" });
      await loadEventMembers();
      if (taskForm.event.value === eventId) await loadAssignees().catch(() => {});
    } catch (error) {
      button.disabled = false;
      membersList.replaceChildren(createElement("p", "task-members-error", error.message));
    }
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

  if (events.length > 0) {
    taskForm = makeTaskForm(events);
    formHost.append(taskForm.form);
    const closeCreateTask = () => createDialog.close();
    taskForm.cancel.addEventListener("click", closeCreateTask);
    document.getElementById("close-task-create").addEventListener("click", closeCreateTask);
    createDialog.addEventListener("click", (event) => {
      if (event.target === createDialog) closeCreateTask();
    });
    createDialog.addEventListener("close", () => createTaskButton.focus());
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
        closeCreateTask();
        try {
          await refreshTasks();
        } catch {
          window.location.reload();
        }
      } catch (error) {
        showErrors(taskForm.errors, error.message.split("\n"));
      } finally {
        taskForm.submit.disabled = false;
      }
    });

    membersForm = makeMembersForm(events);
    membersHost.append(membersForm.form);
    membersList = createElement("div", "task-members-list-area");
    membersList.setAttribute("aria-live", "polite");
    membersHost.append(membersList);
    membersForm.event.addEventListener("change", loadEventMembers);
    loadEventMembers();
    membersForm.form.addEventListener("submit", async (event) => {
      event.preventDefault();
      membersForm.submit.disabled = true;
      clearErrors(membersForm.errors);
      try {
        const eventId = membersForm.event.value;
        const eventName = membersForm.event.selectedOptions[0]?.textContent?.trim() || "this event";
        const addedMember = await requestJson(`/api/events/${eventId}/members`, {
          method: "POST",
          body: JSON.stringify({ email: membersForm.email.value, role: membersForm.role.value })
        });
        membersForm.email.value = "";
        await loadEventMembers();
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
    createTaskButton.hidden = true;
    teammatesTab.hidden = true;
  }

  allTab.addEventListener("click", () => activateTab("all"));
  assignedTab.addEventListener("click", () => activateTab("assigned"));
  teammatesTab.addEventListener("click", () => activateTab("teammates"));
  createTaskButton.addEventListener("click", () => {
    if (!taskForm) return;
    clearErrors(taskForm.errors);
    createDialog.showModal();
    taskForm.title.focus();
  });
  if (events.length === 0 && tasks.length === 0) {
    listArea.replaceChildren(createElement("p", "panel-empty task-empty", "Create an event to start adding tasks."));
  } else renderTasks();
}
