import { showErrors, clearErrors } from "./form-errors.js";

const form = document.getElementById("create-event-form");
const errorList = document.getElementById("form-errors");
const submitButton = form.querySelector('button[type="submit"]');
const dialog = document.getElementById("create-event-dialog");
const formTitle = document.getElementById("create-event-title");
let editingEventId = null;

function resetFormMode() {
  editingEventId = null;
  form.reset();
  clearErrors(errorList);
  formTitle.textContent = "Create event";
  submitButton.textContent = "Create event";
}

function localDateTimeValue(value) {
  if (!value) return "";
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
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
  return {
    ...values,
    starts_at: toIsoOrEmpty(values.starts_at),
    ends_at: toIsoOrEmpty(values.ends_at)
  };
}

async function submitEvent(submission) {
  submission.preventDefault();
  submitButton.disabled = true;
  clearErrors(errorList);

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

    if (dialog) {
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
