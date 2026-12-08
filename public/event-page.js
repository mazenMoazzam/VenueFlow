import { dueDateText, isOverdue } from "./tasks.js";
import { renderFloormapToStaticCanvas } from "./floormap-preview.js";

const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

document.querySelectorAll(".event-page time[datetime]").forEach((element) => {
  element.textContent = dateTimeFormat.format(new Date(element.dateTime));
});

document.querySelectorAll(".event-page-task").forEach((item) => {
  const task = {
    due_date: item.dataset.dueDate || null,
    completed_at: item.dataset.completed === "true" ? true : null
  };
  item.classList.toggle("is-overdue", Boolean(isOverdue(task)));
  item.querySelector(".task-due-date").textContent = dueDateText(task);
});

const map = document.getElementById("event-page-map");
if (map) {
  const image = map.querySelector("img");
  const status = document.getElementById("event-page-map-status");
  const showMap = () => { status.hidden = true; };
  const hideMap = () => { map.hidden = true; };
  if (image.complete) {
    image.naturalWidth ? showMap() : hideMap();
  } else {
    image.addEventListener("load", showMap);
    image.addEventListener("error", hideMap);
  }
}

const pageEl = document.querySelector(".event-page");
const floorplanId = pageEl?.dataset.floorplanId ? Number(pageEl.dataset.floorplanId) : null;
const tabMap = document.getElementById("event-page-tab-map");
const tabFloorplan = document.getElementById("event-page-tab-floorplan");
const fpCard = document.getElementById("event-page-fp-card");
const fpTitle = document.getElementById("event-page-fp-title");
const fpMeta = document.getElementById("event-page-fp-meta");
const fpCanvasEl = document.getElementById("event-page-fp-preview");
const fpDialog = document.getElementById("event-page-fp-dialog");
const fpDialogTitle = document.getElementById("event-page-fp-dialog-title");
const fpDialogMeta = document.getElementById("event-page-fp-dialog-meta");
const fpLargeEl = document.getElementById("event-page-fp-large");
const closeFpDialogBtn = document.getElementById("close-event-page-fp-dialog");

let activeTab = pageEl?.dataset.hasLocation === "true" ? "map" : "floorplan";
let loadedFloormap = null;
let previewCanvas = null;
let largeCanvas = null;

function syncVisualTabs() {
  if (map) map.hidden = activeTab !== "map";
  if (fpCard) fpCard.hidden = activeTab !== "floorplan";
  if (tabMap) {
    tabMap.classList.toggle("is-active", activeTab === "map");
    tabMap.setAttribute("aria-selected", String(activeTab === "map"));
  }
  if (tabFloorplan) {
    tabFloorplan.classList.toggle("is-active", activeTab === "floorplan");
    tabFloorplan.setAttribute("aria-selected", String(activeTab === "floorplan"));
  }
}

if (tabMap) {
  tabMap.addEventListener("click", () => {
    activeTab = "map";
    syncVisualTabs();
  });
}

if (tabFloorplan) {
  tabFloorplan.addEventListener("click", () => {
    activeTab = "floorplan";
    syncVisualTabs();
    if (loadedFloormap && previewCanvas) {
      renderFloormapToStaticCanvas(previewCanvas, loadedFloormap.canvas_data || {}, 440, 240);
    }
  });
}

async function loadEventPageFloorplan() {
  if (!floorplanId || !fpCard) return;
  try {
    const res = await fetch(`/api/floormaps/${encodeURIComponent(floorplanId)}`);
    if (!res.ok) {
      fpCard.hidden = true;
      return;
    }
    const floormap = await res.json();
    loadedFloormap = floormap;
    const data = floormap.canvas_data || {};
    const room = data.room || { width: 18, length: 12, unit: "m" };
    const objs = Array.isArray(data.objects) ? data.objects : [];
    if (fpTitle) fpTitle.textContent = floormap.name || "Floor plan";
    if (fpMeta) fpMeta.textContent = `${room.width} × ${room.length} ${room.unit} · ${objs.length} object${objs.length === 1 ? "" : "s"}`;
    if (fpCanvasEl && window.fabric) {
      if (!previewCanvas) previewCanvas = new window.fabric.StaticCanvas(fpCanvasEl);
      renderFloormapToStaticCanvas(previewCanvas, data, 440, 240);
    }
  } catch {
    fpCard.hidden = true;
  }
}

if (fpCard && fpDialog) {
  fpCard.addEventListener("click", () => {
    if (!loadedFloormap) return;
    const data = loadedFloormap.canvas_data || {};
    const room = data.room || { width: 18, length: 12, unit: "m" };
    const objs = Array.isArray(data.objects) ? data.objects : [];
    if (fpDialogTitle) fpDialogTitle.textContent = loadedFloormap.name || "Floor plan";
    if (fpDialogMeta) fpDialogMeta.textContent = `${room.width} × ${room.length} ${room.unit} · ${objs.length} object${objs.length === 1 ? "" : "s"}`;
    fpDialog.showModal();
    if (fpLargeEl && window.fabric) {
      if (!largeCanvas) largeCanvas = new window.fabric.StaticCanvas(fpLargeEl);
      renderFloormapToStaticCanvas(largeCanvas, data, 840, 560);
    }
  });
}

if (closeFpDialogBtn && fpDialog) {
  closeFpDialogBtn.addEventListener("click", () => fpDialog.close());
  fpDialog.addEventListener("click", (event) => {
    if (event.target === fpDialog) fpDialog.close();
  });
}

loadEventPageFloorplan();
