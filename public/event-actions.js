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
  const budgetLink = document.getElementById("open-event-budget");
  const mapButton = document.getElementById("event-location-map");
  const mapPreview = document.getElementById("event-location-map-image");
  const mapPreviewStatus = document.getElementById("event-location-map-status");
  const mapDialog = document.getElementById("event-map-dialog");
  const mapImage = document.getElementById("event-map-image");
  const mapStatus = document.getElementById("event-map-status");
  const visualSection = document.getElementById("event-visual-section");
  const visualTabs = document.getElementById("event-visual-tabs");
  const tabMap = document.getElementById("event-tab-map");
  const tabFloorplan = document.getElementById("event-tab-floorplan");
  const fpPreviewCard = document.getElementById("event-fp-preview-card");
  const fpPreviewTitle = document.getElementById("event-fp-preview-title");
  const fpPreviewMeta = document.getElementById("event-fp-preview-meta");
  const fpPreviewEl = document.getElementById("event-fp-preview");
  let previewCanvas = null;
  let hasMap = false;
  let hasFloorplan = false;
  let activeVisualTab = "map";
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

  function syncVisualView() {
    if (!visualSection) return;
    visualSection.hidden = !hasMap && !hasFloorplan;
    if (visualTabs) {
      visualTabs.hidden = !(hasMap && hasFloorplan);
    }
    if (!hasMap && hasFloorplan) activeVisualTab = "floorplan";
    if (hasMap && !hasFloorplan) activeVisualTab = "map";

    const showMap = hasMap && activeVisualTab === "map";
    const showFp = hasFloorplan && activeVisualTab === "floorplan";
    mapButton.hidden = !showMap;
    if (fpPreviewCard) fpPreviewCard.hidden = !showFp;

    if (tabMap) {
      tabMap.classList.toggle("is-active", activeVisualTab === "map");
      tabMap.setAttribute("aria-selected", String(activeVisualTab === "map"));
    }
    if (tabFloorplan) {
      tabFloorplan.classList.toggle("is-active", activeVisualTab === "floorplan");
      tabFloorplan.setAttribute("aria-selected", String(activeVisualTab === "floorplan"));
    }
  }

  function showLocationMap(location) {
    hasMap = Boolean(location);
    if (!location) {
      mapPreview.removeAttribute("src");
    } else {
      mapPreview.alt = `Map of ${location}`;
      loadMapImage(mapPreview, mapPreviewStatus, mapImageUrl(location, "small"));
    }
    syncVisualView();
  }

  async function loadFloorplanPreview(floorplanId) {
    hasFloorplan = Boolean(floorplanId);
    if (!floorplanId) {
      syncVisualView();
      return;
    }

    if (fpPreviewTitle) fpPreviewTitle.textContent = "Floor plan";
    if (fpPreviewMeta) fpPreviewMeta.textContent = "Loading…";
    syncVisualView();

    try {
      const res = await fetch(`/api/floormaps/${encodeURIComponent(floorplanId)}`);
      if (!res.ok) {
        hasFloorplan = false;
        syncVisualView();
        return;
      }

      const floormap = await res.json();
      const data = floormap.canvas_data || {};
      const room = data.room || { width: 18, length: 12, unit: "m" };
      const objs = Array.isArray(data.objects) ? data.objects : [];
      const totalCost = objs.reduce((sum, obj) => sum + (Number(obj.cost) || 0), 0);

      if (fpPreviewTitle) fpPreviewTitle.textContent = floormap.name || "Floor plan";
      if (fpPreviewMeta) {
        fpPreviewMeta.textContent = `${room.width} × ${room.length} ${room.unit} · ${objs.length} object${objs.length === 1 ? "" : "s"} · $${totalCost.toFixed(2)}`;
      }

      if (fpPreviewEl && window.fabric) {
        const ppu = Math.min(800 / room.width, 600 / room.length);
        const baseW = Math.round(room.width * ppu);
        const baseH = Math.round(room.length * ppu);
        const scale = Math.min(440 / baseW, 240 / baseH);
        if (!previewCanvas) {
          previewCanvas = new window.fabric.StaticCanvas(fpPreviewEl);
        }
        previewCanvas.setDimensions({
          width: Math.round(baseW * scale),
          height: Math.round(baseH * scale)
        });
        previewCanvas.setZoom(scale);
        previewCanvas.loadFromJSON(data, () => {
          previewCanvas.setBackgroundColor(null, () => previewCanvas.renderAll());
        });
      }
    } catch {
      hasFloorplan = false;
      syncVisualView();
    }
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
      activeVisualTab = event.location ? "map" : "floorplan";
      showLocationMap(event.location);
      loadFloorplanPreview(event.floorplan_id);
      setText("event-details-attendees", event.expected_attendees === null ? null : Number(event.expected_attendees).toLocaleString());
      setText("event-details-budget", event.budget === null ? null : new Intl.NumberFormat(undefined, { style: "currency", currency: event.currency || "USD" }).format(Number(event.budget)));
      setText("event-details-status", formatStatus(event.status));
      sharedNote.textContent = `Shared with you by ${event.owner_name}. You can edit the details; only the owner can delete this event.`;
      sharedNote.hidden = event.is_owner;
      deleteButton.hidden = !event.is_owner;
      budgetLink.href = `/events/${encodeURIComponent(event.id)}/budget`;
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
  mapPreview.addEventListener("error", () => {
    hasMap = false;
    syncVisualView();
  });
  if (tabMap) {
    tabMap.addEventListener("click", () => {
      activeVisualTab = "map";
      syncVisualView();
    });
  }
  if (tabFloorplan) {
    tabFloorplan.addEventListener("click", () => {
      activeVisualTab = "floorplan";
      syncVisualView();
    });
  }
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
    if (!selectedEvent) return;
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
