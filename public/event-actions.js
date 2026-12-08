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
  const eventPageLink = document.getElementById("open-event-page");
  const budgetLink = document.getElementById("open-event-budget");
  const notesLink = document.getElementById("open-event-notes");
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
  const fpDialog = document.getElementById("event-fp-dialog");
  const fpDialogTitle = document.getElementById("event-fp-dialog-title");
  const fpDialogMeta = document.getElementById("event-fp-dialog-meta");
  const fpLargeEl = document.getElementById("event-fp-large");
  const fpOpenEditorLink = document.getElementById("event-fp-open-editor");
  const fpShareBtn = document.getElementById("event-fp-share-btn");
  const closeFpDialogBtn = document.getElementById("close-event-fp-dialog");
  const guestsList = document.getElementById("event-guests-list");
  const guestsEmpty = document.getElementById("event-guests-empty");
  const guestsSummary = document.getElementById("event-guests-summary");
  const guestsMessage = document.getElementById("event-guests-message");
  const guestsForm = document.getElementById("event-guests-form");
  const guestsDialog = document.getElementById("event-guests-dialog");
  const guestStatusLabels = { pending: "Pending", accepted: "Coming", declined: "Not coming" };
  let previewCanvas = null;
  let largePreviewCanvas = null;
  let hasMap = false;
  let hasFloorplan = false;
  let activeVisualTab = "map";
  let selectedEvent = null;
  let selectedFloormap = null;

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

  function applyPreviewObjectRender(obj) {
    if (!obj) return;
    obj.objectCaching = false;
    if (obj.type === "group" && typeof obj.forEachObject === "function") {
      obj.forEachObject((child) => applyPreviewObjectRender(child));
      return;
    }
    if (obj.role === "chair") {
      obj._render = function (ctx) {
        const w = this.width || 20;
        const h = this.height || 20;
        const r = Math.min(3, w * 0.15, h * 0.15);
        const sx = -w / 2;
        const sy = -h / 2 + 2;
        const sw = w;
        const sh = Math.max(4, h - 2);
        ctx.save();
        ctx.fillStyle = this.fill || "#e2e8f0";
        ctx.strokeStyle = this.stroke || "#24222d";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx + r, sy);
        ctx.lineTo(sx + sw - r, sy);
        ctx.quadraticCurveTo(sx + sw, sy, sx + sw, sy + r);
        ctx.lineTo(sx + sw, sy + sh - r);
        ctx.quadraticCurveTo(sx + sw, sy + sh, sx + sw - r, sy + sh);
        ctx.lineTo(sx + r, sy + sh);
        ctx.quadraticCurveTo(sx, sy + sh, sx, sy + sh - r);
        ctx.lineTo(sx, sy + r);
        ctx.quadraticCurveTo(sx, sy, sx + r, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 2, -h / 2 + 1);
        ctx.lineTo(w / 2 - 2, -h / 2 + 1);
        ctx.stroke();
        ctx.restore();
      };
      return;
    }
    if (obj.role === "person") {
      obj._render = function (ctx) {
        const w = this.width || 24;
        const h = this.height || 16;
        const headR = Math.min(w * 0.22, h * 0.34);
        ctx.save();
        ctx.fillStyle = "#ede9fe";
        ctx.strokeStyle = "#5b21b6";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(0, h * 0.14, w * 0.46, h * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -h * 0.18, headR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      return;
    }
    if (obj.role === "window") {
      obj._render = function (ctx) {
        const w = this.width || 60;
        const h = this.height || 10;
        ctx.save();
        ctx.fillStyle = "#e0f2fe";
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = 1.5;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeRect(-w / 2, -h / 2, w, h);
        ctx.beginPath();
        ctx.moveTo(-w / 2, 0);
        ctx.lineTo(w / 2, 0);
        ctx.stroke();
        ctx.restore();
      };
      return;
    }
    if (obj.role === "entrance") {
      obj._render = function (ctx) {
        const w = this.width || 60;
        const h = this.height || 10;
        const dir = this.swing === "out" ? -1 : 1;
        ctx.save();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = "#166534";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-w / 2, -h / 2);
        ctx.lineTo(-w / 2, h / 2);
        ctx.moveTo(w / 2, -h / 2);
        ctx.lineTo(w / 2, h / 2);
        ctx.stroke();
        if (this.doorStyle === "none") {
          ctx.restore();
          return;
        }
        if (this.doorStyle === "double") {
          const r = w / 2;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(-w / 2, 0);
          ctx.lineTo(-w / 2, dir * r);
          ctx.moveTo(w / 2, 0);
          ctx.lineTo(w / 2, dir * r);
          ctx.stroke();
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(-w / 2, 0, r, 0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, dir < 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(w / 2, 0, r, Math.PI, dir > 0 ? Math.PI / 2 : 1.5 * Math.PI, dir > 0);
          ctx.stroke();
        } else {
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(-w / 2, 0);
          ctx.lineTo(-w / 2, dir * w);
          ctx.stroke();
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(-w / 2, 0, w, 0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, dir < 0);
          ctx.stroke();
        }
        ctx.restore();
      };
    }
  }

  function renderFloormapToStaticCanvas(staticCanvas, data, maxWidth, maxHeight) {
    if (!staticCanvas || !window.fabric) return;
    const room = data.room || { width: 18, length: 12, unit: "m" };
    const ppu = Math.min(800 / room.width, 600 / room.length);
    const baseW = Math.round(room.width * ppu);
    const baseH = Math.round(room.length * ppu);
    const wallPad = 42;
    const totalW = baseW + wallPad * 2;
    const totalH = baseH + wallPad * 2;
    const scale = Math.min(maxWidth / totalW, maxHeight / totalH);

    staticCanvas.setDimensions({
      width: Math.round(totalW * scale),
      height: Math.round(totalH * scale)
    });
    staticCanvas.setViewportTransform([scale, 0, 0, scale, wallPad * scale, wallPad * scale]);
    staticCanvas.__fpRoom = { baseW, baseH, ppu, unit: room.unit || "m", scale };

    if (!staticCanvas.__fpWallHooked) {
      staticCanvas.__fpWallHooked = true;
      staticCanvas.on("before:render", () => {
        const meta = staticCanvas.__fpRoom;
        const ctx = staticCanvas.getContext();
        if (!meta || !ctx) return;
        ctx.save();
        const vt = staticCanvas.viewportTransform;
        ctx.transform(vt[0], vt[1], vt[2], vt[3], vt[4], vt[5]);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, meta.baseW, meta.baseH);
        const gridStep = meta.unit === "m" ? meta.ppu / 2 : meta.ppu;
        if (gridStep > 0) {
          ctx.beginPath();
          ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
          ctx.lineWidth = 1 / meta.scale;
          for (let x = gridStep; x < meta.baseW; x += gridStep) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, meta.baseH);
          }
          for (let y = gridStep; y < meta.baseH; y += gridStep) {
            ctx.moveTo(0, y);
            ctx.lineTo(meta.baseW, y);
          }
          ctx.stroke();
        }
        ctx.strokeStyle = "#24222d";
        ctx.lineWidth = 3;
        ctx.strokeRect(0, 0, meta.baseW, meta.baseH);
        ctx.restore();
      });
    }

    staticCanvas.loadFromJSON(data, () => {
      staticCanvas.getObjects().forEach(applyPreviewObjectRender);
      staticCanvas.setBackgroundColor(null, () => staticCanvas.renderAll());
    });
  }

  async function loadFloorplanPreview(floorplanId) {
    hasFloorplan = Boolean(floorplanId);
    selectedFloormap = null;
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
      selectedFloormap = floormap;
      const data = floormap.canvas_data || {};
      const room = data.room || { width: 18, length: 12, unit: "m" };
      const objs = Array.isArray(data.objects) ? data.objects : [];

      if (fpPreviewTitle) fpPreviewTitle.textContent = floormap.name || "Floor plan";
      if (fpPreviewMeta) {
        fpPreviewMeta.textContent = `${room.width} × ${room.length} ${room.unit} · ${objs.length} object${objs.length === 1 ? "" : "s"}`;
      }

      if (fpPreviewEl && window.fabric) {
        if (!previewCanvas) {
          previewCanvas = new window.fabric.StaticCanvas(fpPreviewEl);
        }
        renderFloormapToStaticCanvas(previewCanvas, data, 440, 240);
      }
    } catch {
      hasFloorplan = false;
      syncVisualView();
    }
  }

  function openExpandedFloorplan() {
    if (!selectedFloormap || !fpDialog) return;
    const data = selectedFloormap.canvas_data || {};
    const room = data.room || { width: 18, length: 12, unit: "m" };
    const objs = Array.isArray(data.objects) ? data.objects : [];
    if (fpDialogTitle) fpDialogTitle.textContent = selectedFloormap.name || "Floor plan";
    if (fpDialogMeta) {
      fpDialogMeta.textContent = `${room.width} × ${room.length} ${room.unit} · ${objs.length} object${objs.length === 1 ? "" : "s"}`;
    }
    if (fpOpenEditorLink) {
      fpOpenEditorLink.hidden = !selectedEvent?.can_edit;
      fpOpenEditorLink.href = selectedEvent?.id
        ? `/floormap?eventId=${encodeURIComponent(selectedEvent.id)}`
        : `/floormap?id=${encodeURIComponent(selectedFloormap.id)}`;
    }
    fpDialog.showModal();
    if (fpLargeEl && window.fabric) {
      if (!largePreviewCanvas) {
        largePreviewCanvas = new window.fabric.StaticCanvas(fpLargeEl);
      }
      renderFloormapToStaticCanvas(largePreviewCanvas, data, 840, 560);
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

  function renderGuests(invitations) {
    const counts = { pending: 0, accepted: 0, declined: 0 };
    for (const invitation of invitations) {
      if (counts[invitation.status] !== undefined) counts[invitation.status] += 1;
    }

    guestsSummary.textContent = invitations.length === 0
      ? "No guests invited yet."
      : `${invitations.length} invited · ${counts.pending} pending · ${counts.accepted} coming · ${counts.declined} not coming`;
    guestsEmpty.hidden = invitations.length > 0;
    guestsList.replaceChildren(...invitations.map((invitation) => {
      const item = document.createElement("li");
      item.className = "event-guest";
      const name = document.createElement("span");
      name.className = "event-guest-name";
      name.textContent = invitation.name || invitation.email;
      const meta = document.createElement("span");
      meta.className = "event-guest-meta";
      const status = guestStatusLabels[invitation.status] || invitation.status;
      meta.textContent = invitation.name ? `${invitation.email} · ${status}` : status;
      const actions = document.createElement("span");
      actions.className = "event-guest-actions";
      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "event-guest-copy";
      copyButton.textContent = "Copy RSVP link";
      copyButton.addEventListener("click", async () => {
        const link = `${window.location.origin}/rsvp/${invitation.token}`;
        try {
          await navigator.clipboard.writeText(link);
          copyButton.textContent = "Copied";
        } catch {
          window.prompt("Copy this RSVP link:", link);
        }
        window.setTimeout(() => {
          copyButton.textContent = "Copy RSVP link";
        }, 1600);
      });
      actions.append(meta, copyButton);
      item.append(name, actions);
      return item;
    }));
  }

  async function loadGuests(eventId) {
    guestsMessage.hidden = true;
    guestsList.replaceChildren();
    guestsEmpty.hidden = true;
    guestsSummary.textContent = "Loading guests…";

    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/invitations`);
      if (!response.ok) throw new Error("Unable to load guests");
      renderGuests(await response.json());
    } catch {
      guestsSummary.textContent = "Unable to load guests.";
      guestsMessage.textContent = "Unable to load guests.";
      guestsMessage.hidden = false;
    }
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
      const canEdit = event.can_edit !== false;
      sharedNote.textContent = canEdit
        ? `Shared with you by ${event.owner_name}. You can edit the details; only the owner can delete this event.`
        : `Shared with you by ${event.owner_name} (view only).`;
      sharedNote.hidden = event.is_owner;
      editButton.hidden = !canEdit;
      deleteButton.hidden = !event.is_owner;
      if (guestsForm) guestsForm.hidden = !canEdit;
      eventPageLink.href = `/events/${encodeURIComponent(event.id)}`;
      budgetLink.href = `/events/${encodeURIComponent(event.id)}/budget`;
      notesLink.href = `/events/${encodeURIComponent(event.id)}/notes`;
      detailsMessage.hidden = true;
      detailsContent.hidden = false;
      loadGuests(event.id);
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

  function openGuestsDialog(focusInvite) {
    if (!selectedEvent || !guestsDialog) return;
    guestsDialog.showModal();
    if (focusInvite) guestsForm.elements.name.focus();
  }

  document.getElementById("open-event-guests").addEventListener("click", () => openGuestsDialog(false));
  document.getElementById("open-rsvp-card").addEventListener("click", () => openGuestsDialog(true));
  document.getElementById("close-event-guests").addEventListener("click", () => guestsDialog.close());
  guestsDialog.addEventListener("click", (event) => {
    if (event.target === guestsDialog) guestsDialog.close();
  });

  const closeDetails = () => {
    guestsDialog.close();
    detailsDialog.close();
  };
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
  if (fpPreviewCard) {
    fpPreviewCard.addEventListener("click", openExpandedFloorplan);
  }
  if (closeFpDialogBtn && fpDialog) {
    closeFpDialogBtn.addEventListener("click", () => fpDialog.close());
  }
  if (fpDialog) {
    fpDialog.addEventListener("click", (event) => {
      if (event.target === fpDialog) fpDialog.close();
    });
  }
  if (fpShareBtn) {
    fpShareBtn.addEventListener("click", async () => {
      if (!selectedEvent?.id) return;
      const shareUrl = `${window.location.origin}/events/${encodeURIComponent(selectedEvent.id)}/share`;
      try {
        await navigator.clipboard.writeText(shareUrl);
      } catch {
        // Clipboard permission optional; still open the shareable page
      }
      window.open(shareUrl, "_blank", "noopener");
    });
  }

  guestsForm.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    if (!selectedEvent) return;

    const button = guestsForm.querySelector('button[type="submit"]');
    button.disabled = true;
    guestsMessage.hidden = true;
    guestsMessage.classList.remove("is-success");

    try {
      const response = await fetch(`/api/events/${encodeURIComponent(selectedEvent.id)}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: guestsForm.elements.name.value,
          email: guestsForm.elements.email.value
        })
      });
      const body = await response.json();
      if (!response.ok) {
        guestsMessage.textContent = (body.errors || ["Unable to invite this guest."]).join(" ");
        guestsMessage.hidden = false;
        return;
      }

      guestsForm.reset();
      await loadGuests(selectedEvent.id);
      guestsMessage.classList.toggle("is-success", Boolean(body.emailSent));
      guestsMessage.textContent = body.emailSent
        ? `Invitation email sent to ${body.email}.`
        : (body.emailError || "Guest added. Copy their RSVP link to share it.");
      guestsMessage.hidden = false;
    } catch {
      guestsMessage.textContent = "Unable to invite this guest. Please try again.";
      guestsMessage.hidden = false;
    } finally {
      button.disabled = false;
    }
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
