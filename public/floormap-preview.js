export function applyPreviewObjectRender(obj) {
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

export function renderFloormapToStaticCanvas(staticCanvas, data, maxWidth, maxHeight) {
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
