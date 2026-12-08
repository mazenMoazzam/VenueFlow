const pageEl = document.querySelector(".export-page");
const titleEl = document.getElementById("export-title");
const canvasEl = document.getElementById("export-canvas");
const objectsSectionEl = document.getElementById("export-objects-section");
const objectCountEl = document.getElementById("export-object-count");
const objectsListEl = document.getElementById("export-objects-list");
const mapSectionEl = document.getElementById("export-map-section");
const mapImgEl = document.getElementById("export-location-map");
const optShowGrid = document.getElementById("opt-show-grid");
const btnPrintPdf = document.getElementById("btn-print-pdf");
const btnSharePage = document.getElementById("btn-share-page");
const shareStatusEl = document.getElementById("share-status");

const initialEventId = pageEl?.dataset.eventId ? Number(pageEl.dataset.eventId) : null;
const initialFloormapId = pageEl?.dataset.floormapId ? Number(pageEl.dataset.floormapId) : null;
const isShareView = pageEl?.dataset.shareView === "true";

let exportCanvas = null;

function applySpecialObjectRender(obj) {
  if (!obj) return;
  obj.objectCaching = false;
  if (obj.type === "group" && typeof obj.forEachObject === "function") {
    obj.forEachObject((child) => applySpecialObjectRender(child));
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

function renderExportCanvas(data) {
  if (!canvasEl || !window.fabric || !data) return;
  const room = data.room || { width: 18, length: 12, unit: "m" };
  const ppu = Math.min(800 / room.width, 600 / room.length);
  const baseW = Math.round(room.width * ppu);
  const baseH = Math.round(room.length * ppu);
  const wallPad = 50;
  const totalW = baseW + wallPad * 2;
  const totalH = baseH + wallPad * 2;
  const scale = Math.min(820 / totalW, 540 / totalH);

  if (!exportCanvas) {
    exportCanvas = new window.fabric.StaticCanvas(canvasEl);
    exportCanvas.on("before:render", () => {
      const meta = exportCanvas.__fpRoom;
      const ctx = exportCanvas.getContext();
      if (!meta || !ctx) return;
      ctx.save();
      const vt = exportCanvas.viewportTransform;
      ctx.transform(vt[0], vt[1], vt[2], vt[3], vt[4], vt[5]);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, meta.baseW, meta.baseH);

      if (optShowGrid?.checked) {
        const gridStep = meta.unit === "m" ? meta.ppu / 2 : meta.ppu;
        const majorStep = meta.unit === "m" ? meta.ppu : meta.ppu * 5;
        if (gridStep > 0) {
          ctx.beginPath();
          ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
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
        if (majorStep > 0) {
          ctx.beginPath();
          ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
          ctx.lineWidth = 1 / meta.scale;
          for (let x = majorStep; x < meta.baseW; x += majorStep) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, meta.baseH);
          }
          for (let y = majorStep; y < meta.baseH; y += majorStep) {
            ctx.moveTo(0, y);
            ctx.lineTo(meta.baseW, y);
          }
          ctx.stroke();
        }
      }

      ctx.strokeStyle = "#24222d";
      ctx.lineWidth = 3;
      ctx.strokeRect(0, 0, meta.baseW, meta.baseH);
      ctx.restore();
    });

    exportCanvas.on("after:render", () => {
      const meta = exportCanvas.__fpRoom;
      const ctx = exportCanvas.getContext();
      if (!meta || !ctx) return;
      ctx.save();
      const vt = exportCanvas.viewportTransform;
      ctx.transform(vt[0], vt[1], vt[2], vt[3], vt[4], vt[5]);

      const fontSize = Math.max(10, Math.round(11 / meta.scale));
      ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.fillStyle = "#52504c";
      ctx.strokeStyle = "#8a8780";
      ctx.lineWidth = 1 / meta.scale;

      // Top width measurement
      const topY = -22;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(meta.baseW, topY);
      ctx.moveTo(0, topY - 4);
      ctx.lineTo(0, topY + 4);
      ctx.moveTo(meta.baseW, topY - 4);
      ctx.lineTo(meta.baseW, topY + 4);
      ctx.stroke();

      const wLabel = `${meta.roomWidth} ${meta.unit}`;
      const wMetrics = ctx.measureText(wLabel);
      ctx.fillStyle = "#f5f4ef";
      ctx.fillRect(meta.baseW / 2 - wMetrics.width / 2 - 6, topY - fontSize / 2 - 2, wMetrics.width + 12, fontSize + 4);
      ctx.fillStyle = "#24222d";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(wLabel, meta.baseW / 2, topY);

      // Left length measurement
      const leftX = -22;
      ctx.beginPath();
      ctx.moveTo(leftX, 0);
      ctx.lineTo(leftX, meta.baseH);
      ctx.moveTo(leftX - 4, 0);
      ctx.lineTo(leftX + 4, 0);
      ctx.moveTo(leftX - 4, meta.baseH);
      ctx.lineTo(leftX + 4, meta.baseH);
      ctx.stroke();

      const lLabel = `${meta.roomLength} ${meta.unit}`;
      ctx.save();
      ctx.translate(leftX, meta.baseH / 2);
      ctx.rotate(-Math.PI / 2);
      const lMetrics = ctx.measureText(lLabel);
      ctx.fillStyle = "#f5f4ef";
      ctx.fillRect(-lMetrics.width / 2 - 6, -fontSize / 2 - 2, lMetrics.width + 12, fontSize + 4);
      ctx.fillStyle = "#24222d";
      ctx.fillText(lLabel, 0, 0);
      ctx.restore();

      // Bottom-left scale bar
      const scaleUnits = meta.unit === "ft" ? 5 : 2;
      const scalePx = Math.max(20, Math.round(scaleUnits * meta.ppu));
      const scaleY = meta.baseH + 24;
      ctx.strokeStyle = "#24222d";
      ctx.lineWidth = 1.5 / meta.scale;
      ctx.beginPath();
      ctx.moveTo(0, scaleY - 4);
      ctx.lineTo(0, scaleY);
      ctx.lineTo(scalePx, scaleY);
      ctx.lineTo(scalePx, scaleY - 4);
      ctx.stroke();
      ctx.fillStyle = "#24222d";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(`${scaleUnits} ${meta.unit}`, scalePx + 8, scaleY - 1);

      ctx.restore();
    });
  }

  exportCanvas.setDimensions({
    width: Math.round(totalW * scale),
    height: Math.round(totalH * scale)
  });
  exportCanvas.setViewportTransform([scale, 0, 0, scale, wallPad * scale, wallPad * scale]);
  exportCanvas.__fpRoom = {
    baseW,
    baseH,
    ppu,
    unit: room.unit || "m",
    roomWidth: room.width,
    roomLength: room.length,
    scale
  };

  exportCanvas.loadFromJSON(data, () => {
    exportCanvas.getObjects().forEach(applySpecialObjectRender);
    exportCanvas.setBackgroundColor(null, () => exportCanvas.renderAll());
  });
}

function renderObjectsList(data) {
  if (!objectsSectionEl || !objectsListEl) return;
  const objs = Array.isArray(data?.objects) ? data.objects : [];
  if (objs.length === 0) {
    objectsSectionEl.hidden = true;
    if (objectCountEl) objectCountEl.textContent = "";
    objectsListEl.innerHTML = "";
    return;
  }
  if (objectCountEl) {
    objectCountEl.textContent = `(${objs.length})`;
  }

  const counts = new Map();
  objs.forEach((obj) => {
    const label = (obj.name || (obj.type === "textbox" ? "Text" : (obj.type === "ellipse" ? "Circle" : "Object"))).trim();
    counts.set(label, (counts.get(label) || 0) + 1);
  });

  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  objectsListEl.innerHTML = "";
  sorted.forEach(([name, count]) => {
    const li = document.createElement("li");
    li.className = "sheet-object-item";
    const nameSpan = document.createElement("span");
    nameSpan.className = "sheet-object-name";
    nameSpan.textContent = name;
    const countSpan = document.createElement("span");
    countSpan.className = "sheet-object-count";
    countSpan.textContent = `× ${count}`;
    li.appendChild(nameSpan);
    li.appendChild(countSpan);
    objectsListEl.appendChild(li);
  });
  objectsSectionEl.hidden = false;
}

function applyFloormapPayload(name, data) {
  const payload = data || { objects: [], room: { width: 18, length: 12, unit: "m" } };

  if (titleEl) titleEl.textContent = name || "Untitled Floor Plan";

  renderExportCanvas(payload);
  renderObjectsList(payload);
}

async function initExportPage() {
  const embeddedEl = document.getElementById("export-floormap-data");
  if (embeddedEl) {
    try {
      const embedded = JSON.parse(embeddedEl.textContent);
      if (embedded && embedded.canvas_data) {
        applyFloormapPayload(embedded.name, embedded.canvas_data);
        return;
      }
    } catch {
      // Fall through to API fetch
    }
  }

  if (initialFloormapId) {
    try {
      const res = await fetch(`/api/floormaps/${encodeURIComponent(initialFloormapId)}`);
      if (res.ok) {
        const fm = await res.json();
        applyFloormapPayload(fm.name, fm.canvas_data);
        return;
      }
    } catch (err) {
      console.error("Failed to load floor plan for export:", err);
    }
  }

  applyFloormapPayload("Untitled Floor Plan", { objects: [], room: { width: 18, length: 12, unit: "m" } });
}

if (optShowGrid) {
  optShowGrid.addEventListener("change", () => {
    if (exportCanvas) exportCanvas.renderAll();
  });
}

if (btnPrintPdf) {
  btnPrintPdf.addEventListener("click", () => {
    window.print();
  });
}

if (btnSharePage && initialEventId) {
  btnSharePage.addEventListener("click", async () => {
    const shareUrl = `${window.location.origin}/events/${encodeURIComponent(initialEventId)}/share`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      if (shareStatusEl) shareStatusEl.textContent = "Share link copied!";
    } catch {
      if (shareStatusEl) shareStatusEl.textContent = shareUrl;
    }
    if (!isShareView) {
      window.open(shareUrl, "_blank", "noopener");
    }
  });
}

if (mapImgEl && mapSectionEl) {
  mapImgEl.addEventListener("error", () => {
    mapSectionEl.hidden = true;
  });
}

initExportPage();
