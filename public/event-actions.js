import { openEditEvent } from "./create-event.js";

const detailsDialog = document.getElementById("event-details-dialog");
if (detailsDialog) {
  const detailsContent = document.getElementById("event-details-content");
  const deleteConfirmation = document.getElementById("event-delete-confirm");
  const detailsMessage = document.getElementById("event-details-message");
  const deleteMessage = document.getElementById("event-delete-message");
  const sharedNote = document.getElementById("event-details-shared");
  const editButton = document.getElementById("edit-event-from-details");
  const deleteButton = document.getElementById("delete-event");
  const mapButton = document.getElementById("event-location-map");
  const mapPreview = document.getElementById("event-location-map-image");
  const mapPreviewStatus = document.getElementById("event-location-map-status");
  const mapDialog = document.getElementById("event-map-dialog");
  const mapImage = document.getElementById("event-map-image");
  const mapStatus = document.getElementById("event-map-status");
  let selectedEvent = null;

  function setText(id, value) {
    document.getElementById(id).textContent = value === null || value === undefined || value === ""
      ? "—"
      : value;
  }

  function formatDateTime(value) {
    return value ? new Date(value).toLocaleString() : "—";
  }

  function mapImageUrl(location, size) {
    return `/api/places/map?size=${size}&location=${encodeURIComponent(location)}`;
  }

  function loadMapImage(image, status, url) {
    if (image.getAttribute("src") === url && image.complete && image.naturalWidth) return;
    status.textContent = "Loading map…";
    status.hidden = false;
    image.src = url;
  }

  function preloadLargeMap() {
    if (selectedEvent?.location) new Image().src = mapImageUrl(selectedEvent.location, "large");
  }

  function showLocationMap(location) {
    mapButton.hidden = !location;
    if (!location) return mapPreview.removeAttribute("src");
    mapPreview.alt = `Map of ${location}`;
    loadMapImage(mapPreview, mapPreviewStatus, mapImageUrl(location, "small"));
  }

  function openLocationMap() {
    const location = selectedEvent?.location;
    if (!location) return;
    document.getElementById("event-map-title").textContent = location;
    mapImage.alt = `Map of ${location}`;
    loadMapImage(mapImage, mapStatus, mapImageUrl(location, "large"));
    document.getElementById("event-map-directions").href =
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
    mapDialog.showModal();
  }

  function formatStatus(value) {
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : "—";
  }

  async function showEvent(eventId) {
    selectedEvent = null;
    detailsContent.hidden = true;
    deleteConfirmation.hidden = true;
    detailsMessage.hidden = false;
    detailsMessage.textContent = "Loading event…";
    detailsDialog.showModal();

    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}`);
      const event = await response.json();
      if (!response.ok) throw new Error("Unable to load event");

      selectedEvent = event;
      document.getElementById("event-details-title").textContent = event.name;
      document.getElementById("event-details-description").textContent = event.description || "No description provided.";
      setText("event-details-start", formatDateTime(event.starts_at));
      setText("event-details-end", formatDateTime(event.ends_at));
      setText("event-details-location", event.location);
      showLocationMap(event.location);
      setText("event-details-attendees", event.expected_attendees === null ? null : Number(event.expected_attendees).toLocaleString());
      setText("event-details-budget", event.budget === null ? null : new Intl.NumberFormat(undefined, { style: "currency", currency: event.currency || "USD" }).format(Number(event.budget)));
      setText("event-details-status", formatStatus(event.status));
      sharedNote.textContent = `Shared with you by ${event.owner_name}. Only the owner can edit or delete this event.`;
      sharedNote.hidden = event.is_owner;
      editButton.hidden = !event.is_owner;
      deleteButton.hidden = !event.is_owner;
      detailsMessage.hidden = true;
      detailsContent.hidden = false;
    } catch {
      detailsMessage.textContent = "Unable to load this event. Please close the dialog and try again.";
    }
  }

  document.addEventListener("click", (event) => {
    const card = event.target.closest(".event-card[data-event-id], .calendar-event[data-event-id]");
    if (card) showEvent(card.dataset.eventId);
  });
  document.addEventListener("keydown", (event) => {
    const card = event.target.closest(".event-card[data-event-id]");
    if (card && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      showEvent(card.dataset.eventId);
    }
  });

  const closeDetails = () => detailsDialog.close();
  document.getElementById("close-event-details").addEventListener("click", closeDetails);
  document.getElementById("close-event-details-footer").addEventListener("click", closeDetails);
  detailsDialog.addEventListener("click", (event) => {
    if (event.target === detailsDialog) closeDetails();
  });

  mapPreview.addEventListener("load", () => { mapPreviewStatus.hidden = true; });
  mapPreview.addEventListener("error", () => { mapButton.hidden = true; });
  mapImage.addEventListener("load", () => { mapStatus.hidden = true; });
  mapImage.addEventListener("error", () => { mapStatus.textContent = "Couldn't find this location on the map."; });
  mapButton.addEventListener("pointerenter", preloadLargeMap);
  mapButton.addEventListener("focus", preloadLargeMap);
  mapButton.addEventListener("click", openLocationMap);
  document.getElementById("close-event-map").addEventListener("click", () => mapDialog.close());
  mapDialog.addEventListener("click", (event) => {
    if (event.target === mapDialog) mapDialog.close();
  });

  editButton.addEventListener("click", () => {
    if (!selectedEvent?.is_owner) return;
    detailsDialog.close();
    openEditEvent(selectedEvent);
  });

  deleteButton.addEventListener("click", () => {
    if (!selectedEvent?.is_owner) return;
    detailsContent.hidden = true;
    deleteMessage.hidden = true;
    deleteConfirmation.hidden = false;
  });

  document.getElementById("cancel-delete-event").addEventListener("click", () => {
    deleteConfirmation.hidden = true;
    detailsContent.hidden = false;
  });

  document.getElementById("confirm-delete-event").addEventListener("click", async (clickEvent) => {
    if (!selectedEvent) return;
    const button = clickEvent.currentTarget;
    button.disabled = true;
    deleteMessage.hidden = true;
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(selectedEvent.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Unable to delete event");
      sessionStorage.setItem("venueflow-event-result", JSON.stringify({
        id: selectedEvent.id,
        name: selectedEvent.name,
        action: "deleted"
      }));
      window.location.href = "/";
    } catch {
      deleteMessage.textContent = "Unable to delete this event. Please try again.";
      deleteMessage.hidden = false;
      button.disabled = false;
    }
  });
}
