import { showErrors, clearErrors } from "./form-errors.js";

const form = document.getElementById("create-event-form");
const errorList = document.getElementById("form-errors");
const submitButton = form.querySelector('button[type="submit"]');
const dialog = document.getElementById("create-event-dialog");
const formTitle = document.getElementById("create-event-title");
const floorplanField = document.getElementById("create-event-floorplan-field");
const floorplanSelect = document.getElementById("create-event-floorplan");
const editFpRow = document.getElementById("edit-event-fp-row");
const editFpName = document.getElementById("edit-event-fp-name");
const editFpCreateActions = document.getElementById("edit-event-fp-create-actions");
const editFpManageActions = document.getElementById("edit-event-fp-manage-actions");
const editFpTemplateSelect = document.getElementById("edit-event-fp-template-select");
const editFpUseTemplateBtn = document.getElementById("edit-event-fp-use-template");
const editFpCreateBtn = document.getElementById("edit-event-fp-create");
const editFpEditLink = document.getElementById("edit-event-fp-edit");
const editFpDeleteBtn = document.getElementById("edit-event-fp-delete");
let editingEventId = null;
let editingFloorplanId = null;

async function loadFloorplanTemplates() {
  if (!floorplanSelect) return;
  try {
    const res = await fetch("/api/floormaps?template=true");
    if (!res.ok) return;
    const templates = await res.json();
    const currentValue = floorplanSelect.value;

    floorplanSelect.innerHTML = `
      <option value="">None for now</option>
      <option value="blank">Blank floor plan (open editor)</option>
    `;
    if (templates.length > 0) {
      const group = document.createElement("optgroup");
      group.label = "From template";
      templates.forEach((tpl) => {
        const opt = document.createElement("option");
        opt.value = String(tpl.id);
        opt.textContent = tpl.name;
        group.appendChild(opt);
      });
      floorplanSelect.appendChild(group);
    }
    if (currentValue && floorplanSelect.querySelector(`option[value="${CSS.escape(currentValue)}"]`)) {
      floorplanSelect.value = currentValue;
    }
  } catch {
    // Keep default options if template fetch fails
  }
}

function resetFormMode() {
  editingEventId = null;
  editingFloorplanId = null;
  form.reset();
  clearErrors(errorList);
  formTitle.textContent = "Create event";
  submitButton.textContent = "Create event";
  if (floorplanField) floorplanField.hidden = false;
  if (editFpRow) editFpRow.hidden = true;
  loadFloorplanTemplates();
}

function localDateTimeValue(value) {
  if (!value) return "";
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

async function renderEditFloorplanRow(eventId, floorplanId) {
  if (!editFpRow || !editFpName || !editFpCreateActions || !editFpManageActions) return;
  editingFloorplanId = floorplanId || null;
  editFpRow.hidden = false;
  editFpCreateActions.hidden = true;
  editFpManageActions.hidden = true;

  if (editingFloorplanId) {
    editFpName.value = "Loading…";
    editFpName.readOnly = true;
    editFpManageActions.hidden = false;
    try {
      const res = await fetch(`/api/floormaps/${encodeURIComponent(editingFloorplanId)}`);
      if (res.ok) {
        const fm = await res.json();
        editFpName.value = fm.name || "Floor plan";
      } else {
        editFpName.value = "Floor plan";
      }
    } catch {
      editFpName.value = "Floor plan";
    }
    editFpName.readOnly = false;
    return;
  }

  editFpName.value = "None";
  editFpName.readOnly = true;
  editFpCreateActions.hidden = false;
  if (editFpTemplateSelect) {
    editFpTemplateSelect.innerHTML = '<option value="">Template…</option>';
    try {
      const res = await fetch("/api/floormaps?template=true");
      if (res.ok) {
        const templates = await res.json();
        templates.forEach((tpl) => {
          const opt = document.createElement("option");
          opt.value = String(tpl.id);
          opt.textContent = tpl.name;
          editFpTemplateSelect.appendChild(opt);
        });
      }
    } catch {
      // Keep default option
    }
  }
}

export function openEditEvent(event) {
  editingEventId = event.id;
  form.elements.namedItem("name").value = event.name || "";
  form.elements.namedItem("description").value = event.description || "";
  form.elements.namedItem("starts_at").value = localDateTimeValue(event.starts_at);
  form.elements.namedItem("ends_at").value = localDateTimeValue(event.ends_at);
  form.elements.namedItem("location").value = event.location || "";
  form.elements.namedItem("status").value = event.status || "planning";
  form.elements.namedItem("expected_attendees").value = event.expected_attendees ?? "";
  form.elements.namedItem("budget").value = event.budget ?? "";
  clearErrors(errorList);
  formTitle.textContent = "Edit event";
  submitButton.textContent = "Save changes";
  if (floorplanField) floorplanField.hidden = true;
  if (event.is_owner === false) {
    editingFloorplanId = null;
    if (editFpRow) editFpRow.hidden = true;
  } else {
    renderEditFloorplanRow(event.id, event.floorplan_id);
  }
  dialog.showModal();
}

if (dialog) {
  const openButton = document.getElementById("open-create-event");
  const closeButton = dialog.querySelector(".dialog-close");
  const cancelButton = dialog.querySelector(".dialog-cancel");
  const closeDialog = () => dialog.close();

  openButton.addEventListener("click", () => {
    resetFormMode();
    dialog.showModal();
  });
  closeButton.addEventListener("click", closeDialog);
  cancelButton.addEventListener("click", closeDialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog();
  });
  dialog.addEventListener("close", resetFormMode);

  const resultDialog = document.getElementById("event-result-dialog");
  const resultMessage = document.getElementById("event-result-message");
  const pendingResult = sessionStorage.getItem("venueflow-event-result");
  if (pendingResult) {
    sessionStorage.removeItem("venueflow-event-result");
    try {
      const result = JSON.parse(pendingResult);
      editingEventId = result.id;
      const editButton = document.getElementById("edit-created-event");
      const resultTitle = document.getElementById("event-result-title");
      if (result.action === "deleted") {
        resultMessage.textContent = `${result.name} was deleted.`;
        resultTitle.textContent = "Event deleted";
        editButton.hidden = true;
      } else {
        resultMessage.textContent = result.action === "updated"
          ? `${result.name} was updated successfully.`
          : `${result.name} was created successfully.`;
        resultTitle.textContent = result.action === "updated" ? "Changes saved" : "Event created";
        editButton.hidden = false;
      }
      resultDialog.showModal();
    } catch {
      // Ignore invalid or stale confirmation data.
    }
  }

  const closeResult = () => resultDialog.close();
  document.getElementById("close-event-result").addEventListener("click", closeResult);
  document.getElementById("finish-event-result").addEventListener("click", closeResult);
  document.getElementById("edit-created-event").addEventListener("click", async () => {
    if (!editingEventId) return;
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(editingEventId)}`);
      const event = await response.json();
      if (!response.ok) throw new Error("Unable to load event");
      resultDialog.close();
      openEditEvent(event);
    } catch {
      resultMessage.textContent = "Could not open this event for editing. Please refresh and try again.";
    }
  });
}

function toIsoOrEmpty(localDateTime) {
  return localDateTime ? new Date(localDateTime).toISOString() : "";
}

function readFormValues() {
  const values = Object.fromEntries(new FormData(form));
  delete values.floorplan_choice;
  return {
    ...values,
    starts_at: toIsoOrEmpty(values.starts_at),
    ends_at: toIsoOrEmpty(values.ends_at)
  };
}

async function applyInitialFloorplan(eventBody, choice) {
  if (!choice) return null;
  let canvasData = {
    version: "5.3.1",
    objects: [],
    room: { width: 18, length: 12, unit: "m" }
  };

  if (choice !== "blank") {
    const tplRes = await fetch(`/api/floormaps/${encodeURIComponent(choice)}`);
    if (tplRes.ok) {
      const tpl = await tplRes.json();
      canvasData = tpl.canvas_data || canvasData;
    }
  }

  const createRes = await fetch("/api/floormaps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: `${eventBody.name} Floor Plan`,
      is_template: false,
      event_id: eventBody.id,
      canvas_data: canvasData
    })
  });

  if (!createRes.ok) {
    throw new Error("Unable to attach floor plan");
  }

  return `/floormap?eventId=${encodeURIComponent(eventBody.id)}`;
}

async function saveFloorplanNameIfEditing() {
  if (!editingEventId || !editingFloorplanId || !editFpName || editFpName.readOnly) return;
  const trimmed = editFpName.value.trim();
  if (!trimmed) return;
  await fetch(`/api/floormaps/${encodeURIComponent(editingFloorplanId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: trimmed })
  });
}

async function submitEvent(submission) {
  submission.preventDefault();
  submitButton.disabled = true;
  clearErrors(errorList);
  const floorplanChoice = floorplanField && !floorplanField.hidden && floorplanSelect ? floorplanSelect.value : "";

  try {
    const response = await fetch(editingEventId ? `/api/events/${encodeURIComponent(editingEventId)}` : "/api/events", {
      method: editingEventId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(readFormValues())
    });
    const body = await response.json();

    if (!response.ok) {
      showErrors(errorList, body.errors || ["Unable to create the event."]);
      return;
    }

    await saveFloorplanNameIfEditing();

    if (dialog) {
      if (floorplanChoice) {
        const floormapUrl = await applyInitialFloorplan(body, floorplanChoice);
        if (floormapUrl) {
          window.location.href = floormapUrl;
          return;
        }
      }
      sessionStorage.setItem("venueflow-event-result", JSON.stringify({
        id: body.id,
        name: body.name,
        action: editingEventId ? "updated" : "created"
      }));
      window.location.href = "/";
    } else {
      window.location.href = `/event.html?id=${encodeURIComponent(body.id)}`;
    }
  } catch {
    showErrors(errorList, ["Unable to create the event. Please try again."]);
  } finally {
    submitButton.disabled = false;
  }
}

form.addEventListener("submit", submitEvent);
loadFloorplanTemplates();

async function createFloorplanInEditor(templateId = null) {
  if (!editingEventId) return;
  const eventName = form.elements.namedItem("name").value.trim() || "Event";
  let canvasData = { version: "5.3.1", objects: [], room: { width: 18, length: 12, unit: "m" } };

  if (templateId) {
    const tplRes = await fetch(`/api/floormaps/${encodeURIComponent(templateId)}`);
    if (!tplRes.ok) return;
    const tpl = await tplRes.json();
    canvasData = tpl.canvas_data || canvasData;
  }

  const res = await fetch("/api/floormaps", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: `${eventName} Floor Plan`,
      is_template: false,
      event_id: editingEventId,
      canvas_data: canvasData
    })
  });
  if (res.ok) {
    const created = await res.json();
    await renderEditFloorplanRow(editingEventId, created.id);
  }
}

if (editFpCreateBtn) {
  editFpCreateBtn.addEventListener("click", async () => {
    editFpCreateBtn.disabled = true;
    try {
      await createFloorplanInEditor(null);
    } finally {
      editFpCreateBtn.disabled = false;
    }
  });
}

if (editFpUseTemplateBtn) {
  editFpUseTemplateBtn.addEventListener("click", async () => {
    const templateId = editFpTemplateSelect?.value;
    if (!templateId) return;
    editFpUseTemplateBtn.disabled = true;
    try {
      await createFloorplanInEditor(templateId);
    } finally {
      editFpUseTemplateBtn.disabled = false;
    }
  });
}

if (editFpEditLink) {
  editFpEditLink.addEventListener("click", async () => {
    if (!editingEventId) return;
    editFpEditLink.disabled = true;
    clearErrors(errorList);
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(editingEventId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(readFormValues())
      });
      const body = await response.json();
      if (!response.ok) {
        showErrors(errorList, body.errors || ["Unable to save event changes."]);
        return;
      }
      await saveFloorplanNameIfEditing();
      window.location.href = `/floormap?eventId=${encodeURIComponent(editingEventId)}`;
    } catch {
      showErrors(errorList, ["Unable to save event changes. Please try again."]);
    } finally {
      editFpEditLink.disabled = false;
    }
  });
}

if (editFpDeleteBtn) {
  editFpDeleteBtn.addEventListener("click", async () => {
    if (!editingEventId || !editingFloorplanId) return;
    editFpDeleteBtn.disabled = true;
    try {
      const res = await fetch(`/api/floormaps/${encodeURIComponent(editingFloorplanId)}`, {
        method: "DELETE"
      });
      if (res.ok) {
        await renderEditFloorplanRow(editingEventId, null);
      }
    } finally {
      editFpDeleteBtn.disabled = false;
    }
  });
}
