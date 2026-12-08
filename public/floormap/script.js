fabric.Object.prototype.objectCaching = false;
fabric.Object.prototype.strokeUniform = true;
fabric.Object.prototype.lockScalingFlip = true;

const origTextboxInitDimensions = fabric.Textbox.prototype.initDimensions;
fabric.Textbox.prototype.initDimensions = function () {
  origTextboxInitDimensions.call(this);
  if (this.boxHeight && this.height < this.boxHeight) {
    this.height = this.boxHeight;
  }
  if (!this._boxControlsReady) {
    this.setControlsVisibility({ mt: true, mb: true });
    this._boxControlsReady = true;
  }
};

fabric.Object.prototype.transparentCorners = false;
fabric.Object.prototype.borderColor = '#2f5d46';
fabric.Object.prototype.cornerColor = '#ffffff';
fabric.Object.prototype.cornerStrokeColor = '#2f5d46';
fabric.Object.prototype.cornerStyle = 'circle';
fabric.Object.prototype.cornerSize = 8;
fabric.Object.prototype.padding = 0;

const CANVAS_MAX_WIDTH = 800;
const CANVAS_MAX_HEIGHT = 600;
const WALL_PAD = 42;

let roomWidth = 18;
let roomLength = 12;
let roomUnit = 'm';
let pixelsPerUnit = Math.min(CANVAS_MAX_WIDTH / roomWidth, CANVAS_MAX_HEIGHT / roomLength);
let CANVAS_BASE_WIDTH = Math.round(roomWidth * pixelsPerUnit);
let CANVAS_BASE_HEIGHT = Math.round(roomLength * pixelsPerUnit);
let GRID_SIZE = pixelsPerUnit / 2;

const canvas = new fabric.Canvas('c', {
  width: CANVAS_BASE_WIDTH,
  height: CANVAS_BASE_HEIGHT
});
fabric.Object.prototype.controls.mtr = createRotationControl();
if (fabric.Textbox?.prototype?.controls) {
  fabric.Textbox.prototype.controls.mtr = createRotationControl();
}

canvas.on('before:render', () => {
  const ctx = canvas.getContext();
  if (!ctx) return;
  ctx.save();
  const vt = canvas.viewportTransform;
  ctx.transform(vt[0], vt[1], vt[2], vt[3], vt[4], vt[5]);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS_BASE_WIDTH, CANVAS_BASE_HEIGHT);

  if (showGrid) {
    const majorStep = roomUnit === 'm' ? pixelsPerUnit : pixelsPerUnit * 5;
    if (GRID_SIZE > 0) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1 / canvasZoom;
      for (let x = GRID_SIZE; x < CANVAS_BASE_WIDTH; x += GRID_SIZE) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_BASE_HEIGHT);
      }
      for (let y = GRID_SIZE; y < CANVAS_BASE_HEIGHT; y += GRID_SIZE) {
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_BASE_WIDTH, y);
      }
      ctx.stroke();
    }
    if (majorStep > 0) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1 / canvasZoom;
      for (let x = majorStep; x < CANVAS_BASE_WIDTH; x += majorStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_BASE_HEIGHT);
      }
      for (let y = majorStep; y < CANVAS_BASE_HEIGHT; y += majorStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_BASE_WIDTH, y);
      }
      ctx.stroke();
    }
  }

  ctx.strokeStyle = '#24222d';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, CANVAS_BASE_WIDTH, CANVAS_BASE_HEIGHT);
  ctx.restore();
});

let baseScale = 1;
let userZoom = 1;
let panX = 0;
let panY = 0;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3.0;
let canvasZoom = 1;
let showGrid = true;
let snapToGrid = false;

const FT_PER_METER = 3.28084;

function pxToUnits(px) {
  return px / pixelsPerUnit;
}

function unitsToPx(units) {
  return units * pixelsPerUnit;
}

function formatUnits(units) {
  return Number(units.toFixed(2));
}

function metersToPx(meters) {
  const units = roomUnit === 'ft' ? meters * FT_PER_METER : meters;
  return Math.max(16, Math.round(unitsToPx(units)));
}

function generateTableId() {
  return `tbl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function isBorderObject(obj) {
  return Boolean(obj && (obj.role === 'entrance' || obj.role === 'window'));
}

function applyBorderControls(obj) {
  if (!obj) return;
  if (obj.type === 'group' && typeof obj.forEachObject === 'function') {
    obj.forEachObject((child) => applyBorderControls(child));
    return;
  }

  if (obj.role === 'chair') {
    obj._render = function (ctx) {
      const w = this.width || 20;
      const h = this.height || 20;
      const r = Math.min(3, w * 0.15, h * 0.15);
      const sx = -w / 2;
      const sy = -h / 2 + 2;
      const sw = w;
      const sh = Math.max(4, h - 2);
      ctx.save();
      ctx.fillStyle = this.fill || '#e2e8f0';
      ctx.strokeStyle = this.stroke || '#24222d';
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

      // Backrest bar along local top (-y)
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 2, -h / 2 + 1);
      ctx.lineTo(w / 2 - 2, -h / 2 + 1);
      ctx.stroke();
      ctx.restore();
    };
    return;
  }

  if (obj.role === 'person') {
    obj._render = function (ctx) {
      const w = this.width || 24;
      const h = this.height || 16;
      const headR = Math.min(w * 0.22, h * 0.34);
      ctx.save();
      ctx.fillStyle = '#ede9fe';
      ctx.strokeStyle = '#5b21b6';
      ctx.lineWidth = 1.5;

      // Shoulders
      ctx.beginPath();
      ctx.ellipse(0, h * 0.14, w * 0.46, h * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Head
      ctx.beginPath();
      ctx.arc(0, -h * 0.18, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    return;
  }

  if (!isBorderObject(obj)) return;
  obj.setControlsVisibility({
    mt: false,
    mb: false,
    tl: false,
    tr: false,
    bl: false,
    br: false,
    mtr: false,
    ml: true,
    mr: true
  });

  obj._render = function (ctx) {
    const w = this.width || 60;
    const h = this.height || 10;

    if (this.role === 'window') {
      ctx.save();
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (this.role === 'entrance') {
      const dir = this.swing === 'out' ? -1 : 1;
      const isDouble = this.doorStyle === 'double';
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2, -h / 2, w, h);

      ctx.strokeStyle = '#166534';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-w / 2, -h / 2);
      ctx.lineTo(-w / 2, h / 2);
      ctx.moveTo(w / 2, -h / 2);
      ctx.lineTo(w / 2, h / 2);
      ctx.stroke();

      if (this.doorStyle === 'none') {
        ctx.restore();
        return;
      }

      if (isDouble) {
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
    }
  };
}

function snapToBorder(obj, pointer, forcedSide = null) {
  if (!isBorderObject(obj)) return;
  const px = pointer && typeof pointer.x === 'number' ? pointer.x : obj.left;
  const py = pointer && typeof pointer.y === 'number' ? pointer.y : obj.top;
  const span = Math.max(20, (obj.width || 60) * (obj.scaleX || 1));

  let side = forcedSide;
  if (!side) {
    const dists = [
      { side: 'top', d: Math.abs(py) },
      { side: 'bottom', d: Math.abs(CANVAS_BASE_HEIGHT - py) },
      { side: 'left', d: Math.abs(px) },
      { side: 'right', d: Math.abs(CANVAS_BASE_WIDTH - px) }
    ];
    dists.sort((a, b) => a.d - b.d);
    side = dists[0].side;
  }

  obj.borderSide = side;
  if (side === 'top' || side === 'bottom') {
    const halfSpan = Math.min(span, CANVAS_BASE_WIDTH) / 2;
    const x = Math.max(halfSpan, Math.min(CANVAS_BASE_WIDTH - halfSpan, px));
    const y = side === 'top' ? 0 : CANVAS_BASE_HEIGHT;
    obj.set({ left: x, top: y, angle: side === 'top' ? 0 : 180 });
  } else {
    const halfSpan = Math.min(span, CANVAS_BASE_HEIGHT) / 2;
    const y = Math.max(halfSpan, Math.min(CANVAS_BASE_HEIGHT - halfSpan, py));
    const x = side === 'left' ? 0 : CANVAS_BASE_WIDTH;
    obj.set({ left: x, top: y, angle: side === 'right' ? 90 : 270 });
  }
  obj.setCoords();
}

function generateChairId() {
  return `chr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getChairById(chairId) {
  if (!chairId) return null;
  return canvas.getObjects().find((o) => o.role === 'chair' && o.chairId === chairId) || null;
}

function getPersonOnChair(chairId) {
  if (!chairId) return null;
  return canvas.getObjects().find((o) => o.role === 'person' && o.chairId === chairId) || null;
}

function getAttachedObjectsForTable(table) {
  if (!table || table.role !== 'table' || !table.tableId) return [];
  const chairs = getSeatedChairs(table.tableId);
  const people = [];
  chairs.forEach((c) => {
    const p = getPersonOnChair(c.chairId);
    if (p) people.push(p);
  });
  return [...chairs, ...people, table];
}

function enforceLayerOrder() {
  const objs = canvas.getObjects();
  if (objs.length <= 1) return;

  const borderObjs = objs.filter(isBorderObject);
  const regular = objs.filter((o) => !isBorderObject(o));

  // Ensure each chair sits below its seated person, and both sit below their table
  const ordered = [];
  const placed = new Set();

  regular.forEach((obj) => {
    if (placed.has(obj)) return;
    if (obj.role === 'table' && obj.tableId) {
      const unit = getAttachedObjectsForTable(obj);
      unit.forEach((u) => {
        if (!placed.has(u)) {
          ordered.push(u);
          placed.add(u);
        }
      });
    } else if (obj.role === 'chair') {
      if (obj.tableId && getTableById(obj.tableId)) return; // placed with its table
      ordered.push(obj);
      placed.add(obj);
      const p = getPersonOnChair(obj.chairId);
      if (p && !placed.has(p)) {
        ordered.push(p);
        placed.add(p);
      }
    } else if (obj.role === 'person' && obj.chairId && getChairById(obj.chairId)) {
      return; // placed with its chair
    } else {
      ordered.push(obj);
      placed.add(obj);
    }
  });

  // Catch any remaining unplaced objects
  regular.forEach((obj) => {
    if (!placed.has(obj)) {
      ordered.push(obj);
      placed.add(obj);
    }
  });

  const finalOrder = [...ordered, ...borderObjs];
  finalOrder.forEach((obj, idx) => {
    if (canvas.getObjects().indexOf(obj) !== idx) {
      canvas.moveTo(obj, idx);
    }
  });
}

function bringSelectionToTop(target) {
  if (!target || target.type === 'activeSelection' || isBorderObject(target)) return;
  if (target.role === 'table') {
    getAttachedObjectsForTable(target).forEach((obj) => canvas.bringToFront(obj));
  } else if (target.role === 'chair') {
    const table = target.tableId ? getTableById(target.tableId) : null;
    if (table) {
      getAttachedObjectsForTable(table).forEach((obj) => canvas.bringToFront(obj));
    } else {
      canvas.bringToFront(target);
      const p = getPersonOnChair(target.chairId);
      if (p) canvas.bringToFront(p);
    }
  } else if (target.role === 'person' && target.chairId) {
    const chair = getChairById(target.chairId);
    const table = chair?.tableId ? getTableById(chair.tableId) : null;
    if (table) {
      getAttachedObjectsForTable(table).forEach((obj) => canvas.bringToFront(obj));
    } else if (chair) {
      canvas.bringToFront(chair);
      canvas.bringToFront(target);
    } else {
      canvas.bringToFront(target);
    }
  } else {
    canvas.bringToFront(target);
  }
  canvas.getObjects().filter(isBorderObject).forEach((b) => canvas.bringToFront(b));
}

function getTableById(tableId) {
  if (!tableId) return null;
  return canvas.getObjects().find((o) => o.role === 'table' && o.tableId === tableId) || null;
}

function getSeatedChairs(tableId) {
  if (!tableId) return [];
  return canvas.getObjects().filter((o) => o.role === 'chair' && o.tableId === tableId);
}

function findOverlappingTable(chair) {
  if (!chair) return null;
  const chairBound = getShapeBounds(chair);
  const cx = chairBound.left + chairBound.width / 2;
  const cy = chairBound.top + chairBound.height / 2;
  const tables = canvas.getObjects().filter((o) => o.role === 'table');

  for (let i = tables.length - 1; i >= 0; i--) {
    const table = tables[i];
    const tb = getShapeBounds(table);
    const centerInside = cx >= tb.left && cx <= tb.left + tb.width && cy >= tb.top && cy <= tb.top + tb.height;
    const boxesOverlap = (
      chairBound.left < tb.left + tb.width &&
      chairBound.left + chairBound.width > tb.left &&
      chairBound.top < tb.top + tb.height &&
      chairBound.top + chairBound.height > tb.top
    );
    if (centerInside || boxesOverlap) {
      return table;
    }
  }
  return null;
}

function getTableWorldPose(table) {
  if (table.group) {
    const m = table.calcTransformMatrix();
    const dec = fabric.util.qrDecompose(m);
    return {
      center: { x: m[4], y: m[5] },
      angle: dec.angle,
      scaleX: dec.scaleX,
      scaleY: dec.scaleY
    };
  }
  return {
    center: table.getCenterPoint(),
    angle: table.angle || 0,
    scaleX: table.scaleX || 1,
    scaleY: table.scaleY || 1
  };
}

function placeChairRelativeToTable(chair, table, localX, localY, localAngle, pose) {
  const { center, angle } = pose || getTableWorldPose(table);
  const rad = fabric.util.degreesToRadians(angle);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const worldX = center.x + (localX * cos - localY * sin);
  const worldY = center.y + (localX * sin + localY * cos);
  chair.set({
    left: worldX,
    top: worldY,
    angle: ((angle + localAngle) % 360 + 360) % 360
  });
  chair.setCoords();
  clampToBounds(chair);
  const seatedPerson = getPersonOnChair(chair.chairId);
  if (seatedPerson) {
    snapPersonToChair(seatedPerson, chair);
  }
}

function arrangeChairsAroundTable(table, { skipSet = null } = {}) {
  if (!table || table.role !== 'table' || !table.tableId) return;
  const chairs = getSeatedChairs(table.tableId);
  const n = chairs.length;
  if (n === 0) return;

  const pose = getTableWorldPose(table);

  if (table.type === 'ellipse') {
    const rx = table.rx * pose.scaleX;
    const ry = table.ry * pose.scaleY;
    for (let i = 0; i < n; i++) {
      const chair = chairs[i];
      if (skipSet && skipSet.has(chair)) continue;
      const chairH = (chair.type === 'ellipse' ? chair.ry * 2 : chair.height) * chair.scaleY;
      const tuckOffset = chairH * 0.15;
      const theta = (2 * Math.PI * i) / n - Math.PI / 2;
      const lx = (rx + tuckOffset) * Math.cos(theta);
      const ly = (ry + tuckOffset) * Math.sin(theta);
      const localAngle = fabric.util.radiansToDegrees(theta) + 90;
      placeChairRelativeToTable(chair, table, lx, ly, localAngle, pose);
    }
    return;
  }

  const w = table.width * pose.scaleX;
  const h = table.height * pose.scaleY;
  const placements = [];

  if (n === 1) {
    placements.push(w >= h ? { side: 'top', idx: 0, count: 1 } : { side: 'right', idx: 0, count: 1 });
  } else if (n === 2) {
    if (w >= h) {
      placements.push({ side: 'top', idx: 0, count: 1 }, { side: 'bottom', idx: 0, count: 1 });
    } else {
      placements.push({ side: 'left', idx: 0, count: 1 }, { side: 'right', idx: 0, count: 1 });
    }
  } else {
    const wide = w >= h;
    const endCount = n >= 6 ? 2 : (n % 2 === 1 && Math.max(w, h) < Math.min(w, h) * 2.2 ? 1 : 0);
    const longTotal = n - endCount;
    const sideA = Math.ceil(longTotal / 2);
    const sideB = Math.floor(longTotal / 2);
    const endA = Math.ceil(endCount / 2);
    const endB = Math.floor(endCount / 2);

    if (wide) {
      for (let i = 0; i < sideA; i++) placements.push({ side: 'top', idx: i, count: sideA });
      for (let i = 0; i < sideB; i++) placements.push({ side: 'bottom', idx: i, count: sideB });
      for (let i = 0; i < endA; i++) placements.push({ side: 'left', idx: i, count: endA });
      for (let i = 0; i < endB; i++) placements.push({ side: 'right', idx: i, count: endB });
    } else {
      for (let i = 0; i < sideA; i++) placements.push({ side: 'left', idx: i, count: sideA });
      for (let i = 0; i < sideB; i++) placements.push({ side: 'right', idx: i, count: sideB });
      for (let i = 0; i < endA; i++) placements.push({ side: 'top', idx: i, count: endA });
      for (let i = 0; i < endB; i++) placements.push({ side: 'bottom', idx: i, count: endB });
    }
  }

  chairs.forEach((chair, i) => {
    if (skipSet && skipSet.has(chair)) return;
    const p = placements[i];
    const chairH = (chair.type === 'ellipse' ? chair.ry * 2 : chair.height) * chair.scaleY;
    const tuckOffset = chairH * 0.15;
    const frac = (p.idx + 1) / (p.count + 1) - 0.5;
    let lx = 0;
    let ly = 0;
    let localAngle = 0;
    if (p.side === 'top') {
      lx = frac * w;
      ly = -(h / 2 + tuckOffset);
      localAngle = 0;
    } else if (p.side === 'bottom') {
      lx = frac * w;
      ly = h / 2 + tuckOffset;
      localAngle = 180;
    } else if (p.side === 'left') {
      lx = -(w / 2 + tuckOffset);
      ly = frac * h;
      localAngle = 270;
    } else {
      lx = w / 2 + tuckOffset;
      ly = frac * h;
      localAngle = 90;
    }
    placeChairRelativeToTable(chair, table, lx, ly, localAngle, pose);
  });
}

function handleChairPlacement(chair) {
  if (!chair || chair.role !== 'chair') return false;
  const hitTable = findOverlappingTable(chair);
  const prevTableId = chair.tableId;
  let snapped = false;

  if (hitTable) {
    const limit = Number(hitTable.seatLimit) || 6;
    const otherChairs = getSeatedChairs(hitTable.tableId).filter((c) => c !== chair);
    if (chair.tableId !== hitTable.tableId && otherChairs.length >= limit) {
      chair.tableId = null;
      const tb = getShapeBounds(hitTable);
      const cb = getShapeBounds(chair);
      chair.set({
        left: Math.min(CANVAS_BASE_WIDTH - cb.width / 2, tb.left + tb.width + cb.width / 2 + 8),
        top: tb.top + tb.height / 2
      });
      chair.setCoords();
      clampToBounds(chair);
      if (typeof setSaveStatus === 'function') {
        setSaveStatus(`Table full (${limit}/${limit} seats)`, 'is-error');
      }
    } else {
      chair.tableId = hitTable.tableId;
      arrangeChairsAroundTable(hitTable);
      snapped = true;
    }
    if (prevTableId && prevTableId !== hitTable.tableId) {
      const prevTable = getTableById(prevTableId);
      if (prevTable) arrangeChairsAroundTable(prevTable);
    }
  } else if (prevTableId) {
    chair.tableId = null;
    const prevTable = getTableById(prevTableId);
    if (prevTable) arrangeChairsAroundTable(prevTable);
  }
  return snapped;
}

function findOverlappingChair(person) {
  if (!person) return null;
  const pb = getShapeBounds(person);
  const px = pb.left + pb.width / 2;
  const py = pb.top + pb.height / 2;
  const chairs = canvas.getObjects().filter((o) => o.role === 'chair');

  for (let i = chairs.length - 1; i >= 0; i--) {
    const chair = chairs[i];
    const cb = getShapeBounds(chair);
    const centerInside = px >= cb.left && px <= cb.left + cb.width && py >= cb.top && py <= cb.top + cb.height;
    const boxesOverlap = (
      pb.left < cb.left + cb.width &&
      pb.left + pb.width > cb.left &&
      pb.top < cb.top + cb.height &&
      pb.top + pb.height > cb.top
    );
    if (centerInside || boxesOverlap) {
      return chair;
    }
  }
  return null;
}

function snapPersonToChair(person, chair) {
  if (!person || !chair) return;
  const center = chair.getCenterPoint();
  const angle = chair.angle || 0;
  const rad = fabric.util.degreesToRadians(angle);
  const chairH = (chair.type === 'ellipse' ? chair.ry * 2 : chair.height) * (chair.scaleY || 1);
  // Sit slightly back on the seat so the person isn't pushed deep into the table
  const forward = -chairH * 0.2;
  person.set({
    left: center.x - forward * Math.sin(rad),
    top: center.y + forward * Math.cos(rad),
    angle
  });
  person.setCoords();
  clampToBounds(person);
}

function handlePersonPlacement(person) {
  if (!person || person.role !== 'person') return false;
  const hitChair = findOverlappingChair(person);
  if (hitChair) {
    if (!hitChair.chairId) hitChair.chairId = generateChairId();
    const occupant = getPersonOnChair(hitChair.chairId);
    if (occupant && occupant !== person) {
      person.chairId = null;
      const cb = getShapeBounds(hitChair);
      const pb = getShapeBounds(person);
      person.set({
        left: Math.min(CANVAS_BASE_WIDTH - pb.width / 2, cb.left + cb.width + pb.width / 2 + 8),
        top: cb.top + cb.height / 2
      });
      person.setCoords();
      clampToBounds(person);
      if (typeof setSaveStatus === 'function') {
        setSaveStatus('Chair already occupied', 'is-error');
      }
      return false;
    }
    person.chairId = hitChair.chairId;
    snapPersonToChair(person, hitChair);
    return true;
  }
  person.chairId = null;
  return false;
}

function updateUnitLabels() {
  document.querySelectorAll('[data-unit-label]').forEach((el) => {
    el.textContent = roomUnit;
  });
}

function updateRulersAndScaleBar() {
  const rulerTop = document.getElementById('ruler-top');
  const rulerLeft = document.getElementById('ruler-left');
  const scaleLine = document.getElementById('scale-bar-line');
  const scaleLabel = document.getElementById('scale-bar-label');
  const stepPx = pixelsPerUnit * canvasZoom;

  const vt = canvas.viewportTransform || [canvasZoom, 0, 0, canvasZoom, WALL_PAD * canvasZoom, WALL_PAD * canvasZoom];
  const offsetX = vt[4];
  const offsetY = vt[5];

  if (rulerTop) {
    const rw = canvas.getWidth();
    rulerTop.style.width = `${rw}px`;
    rulerTop.innerHTML = '';
    const tickStep = roomWidth > 60 ? 10 : roomWidth > 30 ? 5 : roomWidth > 16 ? 2 : 1;
    for (let u = 0; u <= roomWidth; u += tickStep) {
      const x = offsetX + u * stepPx;
      if (x < 0 || x > rw) continue;
      const tick = document.createElement('span');
      tick.className = 'ruler-tick-x';
      tick.style.left = `${x}px`;
      tick.textContent = u;
      rulerTop.appendChild(tick);
    }
  }

  if (rulerLeft) {
    const rh = canvas.getHeight();
    rulerLeft.style.height = `${rh}px`;
    rulerLeft.innerHTML = '';
    const tickStep = roomLength > 60 ? 10 : roomLength > 30 ? 5 : roomLength > 16 ? 2 : 1;
    for (let u = 0; u <= roomLength; u += tickStep) {
      const y = offsetY + u * stepPx;
      if (y < 0 || y > rh) continue;
      const tick = document.createElement('span');
      tick.className = 'ruler-tick-y';
      tick.style.top = `${y}px`;
      tick.textContent = u;
      rulerLeft.appendChild(tick);
    }
  }

  if (scaleLine && scaleLabel) {
    const scaleUnits = roomUnit === 'ft' ? 5 : 2;
    scaleLine.style.width = `${Math.max(16, Math.round(scaleUnits * stepPx))}px`;
    scaleLabel.textContent = `${scaleUnits} ${roomUnit}`;
  }
}

function recomputeRoomMetrics({ rescaleObjects = true } = {}) {
  const prevPixelsPerUnit = pixelsPerUnit;
  pixelsPerUnit = Math.min(CANVAS_MAX_WIDTH / roomWidth, CANVAS_MAX_HEIGHT / roomLength);
  CANVAS_BASE_WIDTH = Math.round(roomWidth * pixelsPerUnit);
  CANVAS_BASE_HEIGHT = Math.round(roomLength * pixelsPerUnit);
  GRID_SIZE = roomUnit === 'm' ? pixelsPerUnit / 2 : pixelsPerUnit;

  if (rescaleObjects && prevPixelsPerUnit > 0 && prevPixelsPerUnit !== pixelsPerUnit) {
    const factor = pixelsPerUnit / prevPixelsPerUnit;
    canvas.getObjects().forEach((obj) => {
      obj.set({
        left: obj.left * factor,
        top: obj.top * factor
      });
      if (obj.type === 'polygon') {
        const w = Math.max(10, obj.width * obj.scaleX * factor);
        const h = Math.max(10, obj.height * obj.scaleY * factor);
        obj.set({
          points: getRegularPolygonPoints(obj.sides || 4, w, h),
          width: w,
          height: h,
          scaleX: 1,
          scaleY: 1,
          pathOffset: { x: 0, y: 0 }
        });
      } else if (obj.type === 'ellipse') {
        obj.set({
          rx: Math.max(5, obj.rx * obj.scaleX * factor),
          ry: Math.max(5, obj.ry * obj.scaleY * factor),
          scaleX: 1,
          scaleY: 1
        });
      } else if (obj.type === 'textbox') {
        obj.set({
          width: Math.max(40, obj.width * obj.scaleX * factor),
          boxHeight: obj.boxHeight ? Math.max(24, obj.boxHeight * obj.scaleY * factor) : undefined,
          fontSize: Math.max(8, Math.round((obj.fontSize || 16) * obj.scaleY * factor)),
          scaleX: 1,
          scaleY: 1
        });
        obj.initDimensions();
      } else if (obj.type === 'group') {
        obj.set({
          scaleX: (obj.scaleX || 1) * factor,
          scaleY: (obj.scaleY || 1) * factor
        });
      }
      obj.setCoords();
    });
  }

  canvas.getObjects().forEach((obj) => {
    if (isBorderObject(obj)) {
      snapToBorder(obj, null, obj.borderSide || null);
    } else {
      clampToBounds(obj);
    }
  });
  updateUnitLabels();
  resizeCanvas();
  updatePropertiesPanel();
}

function updateGridVisuals() {
  const container = canvas.wrapperEl;
  if (!container) return;
  const majorUnits = roomUnit === 'm' ? 1 : 5;
  container.classList.toggle('has-grid', showGrid);
  container.style.setProperty('--grid-size', `${GRID_SIZE * canvasZoom}px`);
  container.style.setProperty('--grid-major-size', `${pixelsPerUnit * majorUnits * canvasZoom}px`);
}

function updateZoomLabel() {
  const btnZoomReset = document.getElementById('btn-zoom-reset');
  if (btnZoomReset) {
    btnZoomReset.textContent = `${Math.round(userZoom * 100)}%`;
  }
}

function applyCanvasViewport() {
  canvasZoom = baseScale * userZoom;
  canvas.setViewportTransform([
    canvasZoom,
    0,
    0,
    canvasZoom,
    WALL_PAD * canvasZoom + panX,
    WALL_PAD * canvasZoom + panY
  ]);
  updateGridVisuals();
  updateRulersAndScaleBar();
  updateZoomLabel();
  canvas.calcOffset();
  canvas.requestRenderAll();
}

function setUserZoom(nextZoom, clientX = null, clientY = null) {
  const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
  if (Math.abs(clamped - 1) < 0.02 && clientX === null) {
    userZoom = 1;
    panX = 0;
    panY = 0;
    applyCanvasViewport();
    return;
  }

  const el = canvas.upperCanvasEl || canvas.lowerCanvasEl;
  const rect = el ? el.getBoundingClientRect() : null;
  const mx = clientX !== null && rect ? clientX - rect.left : canvas.getWidth() / 2;
  const my = clientY !== null && rect ? clientY - rect.top : canvas.getHeight() / 2;

  const vt = canvas.viewportTransform;
  const wx = (mx - vt[4]) / vt[0];
  const wy = (my - vt[5]) / vt[3];

  userZoom = clamped;
  const nextScale = baseScale * userZoom;
  if (Math.abs(userZoom - 1) < 0.02 && userZoom === 1) {
    panX = 0;
    panY = 0;
  } else {
    panX = (mx - wx * nextScale) - WALL_PAD * nextScale;
    panY = (my - wy * nextScale) - WALL_PAD * nextScale;
  }
  applyCanvasViewport();
}

function resizeCanvas() {
  const wrapper = document.querySelector('.canvas-wrapper');
  if (!wrapper) return;
  const padding = 56;
  const availableWidth = wrapper.clientWidth - padding;
  if (availableWidth <= 0) return;
  const totalBaseW = CANVAS_BASE_WIDTH + WALL_PAD * 2;
  const totalBaseH = CANVAS_BASE_HEIGHT + WALL_PAD * 2;
  baseScale = Math.min(1, availableWidth / totalBaseW);
  canvas.setDimensions({
    width: Math.round(totalBaseW * baseScale),
    height: Math.round(totalBaseH * baseScale)
  });
  applyCanvasViewport();
}

const zoomTargetEl = canvas.upperCanvasEl || canvas.wrapperEl;
if (zoomTargetEl) {
  zoomTargetEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    setUserZoom(userZoom * factor, e.clientX, e.clientY);
  }, { passive: false });
}

let isPanning = false;
let panLastX = 0;
let panLastY = 0;
if (zoomTargetEl) {
  zoomTargetEl.addEventListener('mousedown', (e) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      isPanning = true;
      panLastX = e.clientX;
      panLastY = e.clientY;
      canvas.selection = false;
      zoomTargetEl.style.cursor = 'grabbing';
    }
  });
  zoomTargetEl.addEventListener('auxclick', (e) => {
    if (e.button === 1) e.preventDefault();
  });
}
window.addEventListener('mousemove', (e) => {
  if (!isPanning) return;
  panX += e.clientX - panLastX;
  panY += e.clientY - panLastY;
  panLastX = e.clientX;
  panLastY = e.clientY;
  applyCanvasViewport();
});
window.addEventListener('mouseup', () => {
  if (isPanning) {
    isPanning = false;
    canvas.selection = true;
    if (zoomTargetEl) zoomTargetEl.style.cursor = '';
  }
});

const btnZoomIn = document.getElementById('btn-zoom-in');
const btnZoomOut = document.getElementById('btn-zoom-out');
const btnZoomReset = document.getElementById('btn-zoom-reset');
if (btnZoomIn) btnZoomIn.addEventListener('click', () => setUserZoom(userZoom * 1.2));
if (btnZoomOut) btnZoomOut.addEventListener('click', () => setUserZoom(userZoom / 1.2));
if (btnZoomReset) {
  btnZoomReset.addEventListener('click', () => {
    userZoom = 1;
    panX = 0;
    panY = 0;
    applyCanvasViewport();
  });
}

const resizeObserver = new ResizeObserver(() => {
  resizeCanvas();
});
const wrapperEl = document.querySelector('.canvas-wrapper');
if (wrapperEl) {
  resizeObserver.observe(wrapperEl);
}
window.addEventListener('resize', resizeCanvas);

const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 50;
const SERIALIZED_PROPS = ['name', 'sides', 'ratioLocked', 'lockUniScaling', 'points', 'pathOffset', 'boxHeight', 'role', 'tableId', 'chairId', 'seatLimit', 'borderSide', 'doorStyle', 'swing'];
let isHistoryProcessing = false;
let isInitializing = true;

function getCanvasData() {
  return {
    ...canvas.toJSON(SERIALIZED_PROPS),
    room: {
      width: roomWidth,
      length: roomLength,
      unit: roomUnit
    }
  };
}

function saveState() {
  if (isHistoryProcessing) return;
  const json = JSON.stringify(getCanvasData());
  if (undoStack.length > 0 && undoStack[undoStack.length - 1] === json) {
    return;
  }
  undoStack.push(json);
  if (undoStack.length > MAX_HISTORY) {
    undoStack.shift();
  }
  redoStack.length = 0;
  updateHistoryButtons();
  if (!isInitializing) {
    markUnsaved();
  }
}

function undo() {
  if (undoStack.length <= 1 || isHistoryProcessing) return;
  isHistoryProcessing = true;
  const currentState = undoStack.pop();
  redoStack.push(currentState);
  const prevState = undoStack[undoStack.length - 1];
  canvas.loadFromJSON(prevState, () => {
    canvas.getObjects().forEach(applyBorderControls);
    enforceLayerOrder();
    resizeCanvas();
    canvas.renderAll();
    isHistoryProcessing = false;
    updatePropertiesPanel();
    updateHistoryButtons();
    updateContextMenuState();
  });
}

function redo() {
  if (redoStack.length === 0 || isHistoryProcessing) return;
  isHistoryProcessing = true;
  const nextState = redoStack.pop();
  undoStack.push(nextState);
  canvas.loadFromJSON(nextState, () => {
    canvas.getObjects().forEach(applyBorderControls);
    enforceLayerOrder();
    resizeCanvas();
    canvas.renderAll();
    isHistoryProcessing = false;
    updatePropertiesPanel();
    updateHistoryButtons();
    updateContextMenuState();
  });
}

function resetCanvas() {
  if (canvas.getObjects().length === 0) return;
  canvas.discardActiveObject();
  canvas.clear();
  canvas.setBackgroundColor('#ffffff', () => {
    canvas.renderAll();
    saveState();
    updatePropertiesPanel();
    updateContextMenuState();
    updateHistoryButtons();
  });
}

function bindPaletteDrag(item, getPayload) {
  item.addEventListener('dragstart', (e) => {
    const payload = getPayload();
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('application/x-venueflow-palette', JSON.stringify(payload));

    const preview = item.querySelector('.card-preview svg, svg, .card-preview');
    if (preview && e.dataTransfer.setDragImage) {
      const rect = preview.getBoundingClientRect();
      e.dataTransfer.setDragImage(preview, rect.width / 2, rect.height / 2);
    }
  });
}

document.querySelectorAll('.palette-card[data-type]').forEach((item) => {
  const type = item.dataset.type || item.getAttribute('data-type');
  bindPaletteDrag(item, () => {
    if (['text', 'round-table', 'banquet-table', 'table', 'chair', 'entrance', 'window', 'person'].includes(type)) {
      return { shapeType: type };
    }
    return { shapeType: type === 'circle' ? 'circle' : 'polygon', sides: 4 };
  });
});

const dropTarget = document.querySelector('.canvas-wrapper') || canvas.wrapperEl;

dropTarget.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes('application/x-venueflow-palette')) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});

dropTarget.addEventListener('drop', async (e) => {
  const raw = e.dataTransfer.getData('application/x-venueflow-palette');
  if (!raw) return;
  e.preventDefault();

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return;
  }

  const pointer = canvas.getPointer(e);

  const finalizeDrop = async (shape) => {
    if (!shape) return;
    canvas.add(shape);
    if (isBorderObject(shape)) {
      snapToBorder(shape, pointer);
    } else {
      clampToBounds(shape);
    }
    const snapped = shape.role === 'chair'
      ? handleChairPlacement(shape)
      : (shape.role === 'person' ? handlePersonPlacement(shape) : false);
    if (!snapped) {
      bringSelectionToTop(shape);
    }
    enforceLayerOrder();
    if (snapped) {
      canvas.discardActiveObject();
    } else {
      canvas.setActiveObject(shape);
    }
    canvas.requestRenderAll();
    saveState();

    if (payload.fromPresetsTab && payload.presetId) {
      if (currentFloormapId) {
        try {
          await fetch(`/api/objects/${encodeURIComponent(payload.presetId)}/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ floormap_id: currentFloormapId })
          });
        } catch (err) {
          console.error('Failed to import preset into floorplan:', err);
        }
      } else {
        pendingFloorplanObjectIds.add(Number(payload.presetId));
      }
      await refreshObjectLists();
    }
  };

  if (payload.shapeType === 'group' && payload.groupData) {
    fabric.util.enlivenObjects([payload.groupData], ([grp]) => {
      if (!grp) return;
      grp.set({
        left: pointer.x,
        top: pointer.y,
        name: payload.name || grp.name || 'Group'
      });
      applyBorderControls(grp);
      grp.setCoords();
      finalizeDrop(grp);
    });
    return;
  }

  const shape = createShape(pointer.x, pointer.y, payload);
  await finalizeDrop(shape);
});

let clipboard = null;
let pasteOffset = 20;
let lastRightClickPointer = null;

function copyObject() {
  const active = canvas.getActiveObject();
  if (!active) return;
  active.clone((cloned) => {
    clipboard = cloned;
    pasteOffset = 20;
    updateContextMenuState();
  }, SERIALIZED_PROPS);
}

function pasteObject(targetX, targetY) {
  if (!clipboard) return;
  clipboard.clone((cloned) => {
    canvas.discardActiveObject();
    if (typeof targetX === 'number' && typeof targetY === 'number') {
      cloned.set({
        left: targetX,
        top: targetY
      });
    } else {
      cloned.set({
        left: cloned.left + pasteOffset,
        top: cloned.top + pasteOffset
      });
      pasteOffset += 20;
    }
    cloned.setCoords();
    if (cloned.type === 'activeSelection') {
      cloned.canvas = canvas;
      cloned.forEachObject((obj) => {
        if (obj.role === 'table') obj.tableId = generateTableId();
        if (obj.role === 'chair') {
          obj.tableId = null;
          obj.chairId = generateChairId();
        }
        if (obj.role === 'person') obj.chairId = null;
        canvas.add(obj);
        if (isBorderObject(obj)) {
          applyBorderControls(obj);
          snapToBorder(obj);
        } else {
          applyBorderControls(obj);
          clampToBounds(obj);
        }
      });
      cloned.setCoords();
    } else {
      if (cloned.role === 'table') cloned.tableId = generateTableId();
      if (cloned.role === 'chair') {
        cloned.tableId = null;
        cloned.chairId = generateChairId();
      }
      if (cloned.role === 'person') cloned.chairId = null;
      canvas.add(cloned);
      if (isBorderObject(cloned)) {
        applyBorderControls(cloned);
        snapToBorder(cloned);
      } else {
        applyBorderControls(cloned);
        clampToBounds(cloned);
      }
    }
    enforceLayerOrder();
    canvas.setActiveObject(cloned);
    canvas.requestRenderAll();
    saveState();
    updatePropertiesPanel();
    updateContextMenuState();
  }, SERIALIZED_PROPS);
}

function deleteSelected() {
  const activeObjects = canvas.getActiveObjects();
  if (activeObjects && activeObjects.length) {
    const deletedTableIds = new Set();
    const deletedChairIds = new Set();
    const affectedTableIds = new Set();
    activeObjects.forEach((obj) => {
      if (obj.role === 'table' && obj.tableId) deletedTableIds.add(obj.tableId);
      if (obj.role === 'chair') {
        if (obj.tableId) affectedTableIds.add(obj.tableId);
        if (obj.chairId) deletedChairIds.add(obj.chairId);
      }
      canvas.remove(obj);
    });
    canvas.getObjects().forEach((obj) => {
      if (obj.role === 'chair' && obj.tableId && deletedTableIds.has(obj.tableId)) {
        obj.tableId = null;
      }
      if (obj.role === 'person' && obj.chairId && deletedChairIds.has(obj.chairId)) {
        obj.chairId = null;
      }
    });
    affectedTableIds.forEach((tid) => {
      if (!deletedTableIds.has(tid)) {
        const table = getTableById(tid);
        if (table) arrangeChairsAroundTable(table);
      }
    });
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    saveState();
    updatePropertiesPanel();
    updateContextMenuState();
  }
}

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveFloormap();
    return;
  }
  if (e.key === 'Escape') {
    hideContextMenu();
    return;
  }
  const tag = document.activeElement ? document.activeElement.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) {
    return;
  }
  if (canvas.getActiveObject()?.isEditing) {
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    deleteSelected();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
    e.preventDefault();
    copyObject();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
    e.preventDefault();
    pasteObject();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
    e.preventDefault();
    redo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'g') {
    e.preventDefault();
    groupSelected();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
    e.preventDefault();
    ungroupSelected();
    return;
  }
});

function syncSelectionTables(target) {
  if (!target) return;
  if (target.role === 'table') {
    arrangeChairsAroundTable(target);
  } else if (target.role === 'chair' && target.chairId) {
    const seatedPerson = getPersonOnChair(target.chairId);
    if (seatedPerson) snapPersonToChair(seatedPerson, target);
  } else if (target.type === 'activeSelection') {
    const objs = target.getObjects();
    const skipSet = new Set(objs);
    objs.forEach((obj) => {
      if (obj.role === 'table') {
        arrangeChairsAroundTable(obj, { skipSet });
      } else if (obj.role === 'chair' && obj.chairId) {
        const seatedPerson = getPersonOnChair(obj.chairId);
        if (seatedPerson && !skipSet.has(seatedPerson)) {
          snapPersonToChair(seatedPerson, obj);
        }
      }
    });
  }
}

canvas.on('object:moving', (e) => {
  if (isBorderObject(e.target)) {
    snapToBorder(e.target, e.pointer);
    return;
  }
  if (snapToGrid && e.target) {
    e.target.set({
      left: Math.round(e.target.left / GRID_SIZE) * GRID_SIZE,
      top: Math.round(e.target.top / GRID_SIZE) * GRID_SIZE
    });
  }
  clampToBounds(e.target);
  syncSelectionTables(e.target);
});

canvas.on('object:rotating', (e) => {
  syncSelectionTables(e.target);
  updatePropertiesPanel();
});

function isWithinCanvasBounds(target) {
  const bound = getShapeBounds(target);
  return (
    bound.left >= -0.5 &&
    bound.top >= -0.5 &&
    bound.left + bound.width <= CANVAS_BASE_WIDTH + 0.5 &&
    bound.top + bound.height <= CANVAS_BASE_HEIGHT + 0.5
  );
}

function clampScalingToCanvas(target, anchor, originX, originY, applyFraction) {
  if (isWithinCanvasBounds(target)) return;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    applyFraction(mid);
    target.setPositionByOrigin(anchor, originX, originY);
    if (isWithinCanvasBounds(target)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  applyFraction(lo);
  target.setPositionByOrigin(anchor, originX, originY);
}

function isPointerPastAnchor(target, pointer, originX, originY) {
  if (!pointer) return { pastX: false, pastY: false };
  const local = target.toLocalPoint(new fabric.Point(pointer.x, pointer.y), originX, originY);
  return {
    pastX: (originX === 'left' && local.x <= 0) || (originX === 'right' && local.x >= 0),
    pastY: (originY === 'top' && local.y <= 0) || (originY === 'bottom' && local.y >= 0)
  };
}

canvas.on('object:scaling', (e) => {
  if (!e.transform) return;
  const target = e.target;
  const { originX, originY } = e.transform;
  const anchor = target.getPointByOrigin(originX, originY);
  const { pastX, pastY } = isPointerPastAnchor(target, e.pointer, originX, originY);
  const minSize = 20;

  if (isBorderObject(target)) {
    const start = target._transformStart || { width: target.width };
    const side = target.borderSide || 'top';
    const isHoriz = side === 'top' || side === 'bottom';
    const wallLen = isHoriz ? CANVAS_BASE_WIDTH : CANVAS_BASE_HEIGHT;
    const local = e.pointer
      ? target.toLocalPoint(new fabric.Point(e.pointer.x, e.pointer.y), originX, originY)
      : null;
    const rawW = local ? (originX === 'left' ? local.x : -local.x) : (start.width * target.scaleX);
    let desiredW = pastX ? minSize : Math.max(minSize, Math.min(wallLen, rawW));

    const anchorCoord = isHoriz ? anchor.x : anchor.y;
    const dirSign = (
      (side === 'top' && originX === 'left') ||
      (side === 'bottom' && originX === 'right') ||
      (side === 'right' && originX === 'left') ||
      (side === 'left' && originX === 'right')
    ) ? 1 : -1;
    const maxTowardEnd = dirSign > 0 ? (wallLen - anchorCoord) : anchorCoord;
    desiredW = Math.max(minSize, Math.min(desiredW, maxTowardEnd));

    const pts = getRegularPolygonPoints(4, desiredW, target.height);
    target.set({
      points: pts,
      width: desiredW,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      pathOffset: { x: 0, y: 0 }
    });
    target.setPositionByOrigin(anchor, originX, originY);
    target.setCoords();
    updatePropertiesPanel();
    return;
  }

  if (target.type === 'textbox') {
    const start = target._transformStart || { width: target.width, height: target.height, boxHeight: target.boxHeight || target.height };
    const prev = target._lastValidBox || { width: start.width, boxHeight: start.boxHeight };
    const minW = Math.max(40, target.getMinWidth());
    target.initDimensions();
    const minH = target.calcTextHeight();
    const local = e.pointer
      ? target.toLocalPoint(new fabric.Point(e.pointer.x, e.pointer.y), originX, originY)
      : null;

    let desiredW = start.width;
    let desiredH = start.boxHeight;

    if (local) {
      if (['tl', 'tr', 'bl', 'br', 'ml', 'mr'].includes(e.transform.corner)) {
        const rawW = originX === 'left' ? local.x : -local.x;
        desiredW = Math.max(minW, rawW);
      }
      if (['tl', 'tr', 'bl', 'br', 'mt', 'mb'].includes(e.transform.corner)) {
        const rawH = originY === 'top' ? local.y : -local.y;
        desiredH = Math.max(minH, rawH);
      }
    }

    const applyBox = (w, h) => {
      target.set({ width: w, boxHeight: h, scaleX: 1, scaleY: 1, flipX: false, flipY: false });
      target.initDimensions();
    };

    applyBox(desiredW, desiredH);
    target.setPositionByOrigin(anchor, originX, originY);
    clampScalingToCanvas(target, anchor, originX, originY, (t) => {
      applyBox(prev.width + (desiredW - prev.width) * t, prev.boxHeight + (desiredH - prev.boxHeight) * t);
    });
    if (isWithinCanvasBounds(target)) {
      target._lastValidBox = { width: target.width, boxHeight: target.boxHeight };
    }
    updatePropertiesPanel();
    return;
  }

  const prevScaleX = target._lastValidScale?.scaleX ?? target.scaleX;
  const prevScaleY = target._lastValidScale?.scaleY ?? target.scaleY;

  if (target.type === 'polygon') {
    if (target.flipX || pastX || target.width * target.scaleX < minSize) {
      target.flipX = false;
      target.scaleX = minSize / target.width;
    }
    if (isBorderObject(target)) {
      target.flipY = false;
      target.scaleY = 1;
    } else {
      if (target.flipY || pastY || target.height * target.scaleY < minSize) {
        target.flipY = false;
        target.scaleY = minSize / target.height;
      }
      if (['ml', 'mr', 'mt', 'mb'].includes(e.transform?.corner)) {
        target.ratioLocked = false;
        target.lockUniScaling = false;
        if (propRatioLock) propRatioLock.checked = false;
      }
    }
  } else if (target.type === 'group') {
    if (target.flipX || pastX || target.width * target.scaleX < minSize) {
      target.flipX = false;
      target.scaleX = minSize / target.width;
    }
    if (target.flipY || pastY || target.height * target.scaleY < minSize) {
      target.flipY = false;
      target.scaleY = minSize / target.height;
    }
    if (['ml', 'mr', 'mt', 'mb'].includes(e.transform?.corner)) {
      target.ratioLocked = false;
      target.lockUniScaling = false;
      if (propRatioLock) propRatioLock.checked = false;
    }
  } else if (target.type === 'ellipse') {
    if (target.flipX || pastX || target.rx * target.scaleX < minSize / 2) {
      target.flipX = false;
      target.scaleX = (minSize / 2) / target.rx;
    }
    if (target.flipY || pastY || target.ry * target.scaleY < minSize / 2) {
      target.flipY = false;
      target.scaleY = (minSize / 2) / target.ry;
    }
    if (['ml', 'mr', 'mt', 'mb'].includes(e.transform?.corner)) {
      target.ratioLocked = false;
      target.lockUniScaling = false;
      if (propRatioLock) propRatioLock.checked = false;
    }
  }

  const targetScaleX = target.scaleX;
  const targetScaleY = target.scaleY;
  target.setPositionByOrigin(anchor, originX, originY);
  clampScalingToCanvas(target, anchor, originX, originY, (t) => {
    target.set({
      scaleX: prevScaleX + (targetScaleX - prevScaleX) * t,
      scaleY: prevScaleY + (targetScaleY - prevScaleY) * t
    });
  });

  if (isWithinCanvasBounds(target)) {
    target._lastValidScale = { scaleX: target.scaleX, scaleY: target.scaleY };
  }
  if (target.role === 'table') {
    arrangeChairsAroundTable(target);
  }
  updatePropertiesPanel();
});

canvas.on('object:resizing', (e) => {
  if (!e.transform || !e.target || e.target.type !== 'textbox') return;
  const target = e.target;
  const { originX, originY } = e.transform;
  const anchor = target.getPointByOrigin(originX, originY);
  const { pastX } = isPointerPastAnchor(target, e.pointer, originX, originY);
  const prevW = target._lastValidBox?.width ?? target.width;
  const minW = Math.max(40, target.getMinWidth());
  const desiredW = pastX ? minW : Math.max(minW, target.width);

  target.set({ width: desiredW });
  target.initDimensions();
  target.setPositionByOrigin(anchor, originX, originY);

  clampScalingToCanvas(target, anchor, originX, originY, (t) => {
    target.set({ width: prevW + (desiredW - prevW) * t });
    target.initDimensions();
  });

  if (isWithinCanvasBounds(target)) {
    target._lastValidBox = { width: target.width, boxHeight: target.boxHeight || target.height };
  }
  updatePropertiesPanel();
});

canvas.on('before:transform', (e) => {
  const target = e.transform?.target;
  if (target) {
    target._transformStart = {
      width: target.width,
      height: target.height,
      boxHeight: target.boxHeight || target.height,
      scaleX: target.scaleX,
      scaleY: target.scaleY
    };
    target._lastValidScale = { scaleX: target.scaleX, scaleY: target.scaleY };
    target._lastValidBox = { width: target.width, boxHeight: target.boxHeight || target.height };

    if (target.type !== 'textbox') {
      if (['ml', 'mr', 'mt', 'mb'].includes(e.transform.corner)) {
        target.ratioLocked = false;
        target.lockUniScaling = false;
        if (propRatioLock) propRatioLock.checked = false;
      } else if (target.ratioLocked !== false) {
        target.lockUniScaling = true;
      }
    }
  }
});

canvas.on('object:modified', (e) => {
  const target = e.target;
  if (target.type === 'polygon') {
    const sides = target.sides || 4;
    const newW = Math.round(target.width * target.scaleX);
    const newH = Math.round(target.height * target.scaleY);
    const pts = getRegularPolygonPoints(sides, newW, newH);
    target.set({
      points: pts,
      width: newW,
      height: newH,
      scaleX: 1,
      scaleY: 1,
      pathOffset: { x: 0, y: 0 }
    });
  } else if (target.type === 'ellipse') {
    target.set({
      rx: Math.round(target.rx * target.scaleX),
      ry: Math.round(target.ry * target.scaleY),
      scaleX: 1,
      scaleY: 1
    });
  } else if (target.type === 'textbox') {
    target.initDimensions();
    const minH = target.calcTextHeight();
    target.set({
      width: Math.max(40, Math.round(target.width)),
      boxHeight: target.boxHeight > minH ? Math.round(target.boxHeight) : 0,
      scaleX: 1,
      scaleY: 1
    });
    target.initDimensions();
  }
  if (isBorderObject(target)) {
    snapToBorder(target, null, target.borderSide || null);
  } else {
    clampToBounds(target);
  }
  if (target.role === 'table') {
    arrangeChairsAroundTable(target);
  } else if (target.role === 'chair') {
    if (handleChairPlacement(target)) {
      canvas.discardActiveObject();
    } else if (target.chairId) {
      const seatedPerson = getPersonOnChair(target.chairId);
      if (seatedPerson) snapPersonToChair(seatedPerson, target);
    }
  } else if (target.role === 'person') {
    if (handlePersonPlacement(target)) {
      canvas.discardActiveObject();
    }
  } else if (target.type === 'activeSelection') {
    syncSelectionTables(target);
  }
  enforceLayerOrder();
  canvas.requestRenderAll();
  saveState();
  updatePropertiesPanel();
});

function enforceTextboxVerticalLimit(target) {
  if (!target || target.type !== 'textbox') return true;
  target.initDimensions();
  if (target.height * (target.scaleY || 1) <= CANVAS_BASE_HEIGHT) {
    target._lastValidText = target.text;
    return true;
  }
  if (target._lastValidText !== undefined) {
    target.set('text', target._lastValidText);
    if (target.hiddenTextarea) {
      target.hiddenTextarea.value = target._lastValidText;
    }
    target.initDimensions();
    canvas.requestRenderAll();
  }
  return false;
}

canvas.on('text:editing:entered', (e) => {
  if (e.target) {
    e.target._lastValidText = e.target.text;
  }
});

canvas.on('text:changed', (e) => {
  const target = e.target;
  if (!target) return;
  enforceTextboxVerticalLimit(target);
  if (propText && document.activeElement !== propText) {
    propText.value = target.text || '';
  }
  clampToBounds(target);
});

canvas.on('text:editing:exited', (e) => {
  if (e.target) {
    clampToBounds(e.target);
  }
  updatePropertiesPanel();
  saveState();
});

function syncDeselectedChairs(deselected) {
  if (!Array.isArray(deselected) || deselected.length <= 1) return;
  const deselectedSet = new Set(deselected);
  let changed = false;
  deselected.forEach((obj) => {
    if (obj.role === 'chair') {
      const table = getTableById(obj.tableId);
      if (!table || !deselectedSet.has(table)) {
        handleChairPlacement(obj);
        changed = true;
      }
    }
  });
  if (changed) {
    enforceLayerOrder();
    canvas.requestRenderAll();
  }
}

function stripBorderObjectsFromGroupSelection() {
  const active = canvas.getActiveObject();
  if (!active || active.type !== 'activeSelection') return false;
  const objs = active.getObjects();
  if (!objs.some(isBorderObject)) return false;

  const kept = objs.filter((o) => !isBorderObject(o));
  canvas.discardActiveObject();
  if (kept.length > 1) {
    canvas.setActiveObject(new fabric.ActiveSelection(kept, { canvas }));
  } else if (kept.length === 1) {
    canvas.setActiveObject(kept[0]);
  }
  canvas.requestRenderAll();
  return true;
}

canvas.on('selection:created', () => {
  if (stripBorderObjectsFromGroupSelection()) return;
  bringSelectionToTop(canvas.getActiveObject());
  updatePropertiesPanel();
  updateContextMenuState();
});
canvas.on('selection:updated', (e) => {
  syncDeselectedChairs(e.deselected);
  if (stripBorderObjectsFromGroupSelection()) return;
  bringSelectionToTop(canvas.getActiveObject());
  updatePropertiesPanel();
  updateContextMenuState();
});
canvas.on('selection:cleared', (e) => {
  syncDeselectedChairs(e.deselected);
  updatePropertiesPanel();
  updateContextMenuState();
  updateHistoryButtons();
});

const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');
const btnReset = document.getElementById('btn-reset');
const ctxMenu = document.getElementById('context-menu');
const ctxUndo = document.getElementById('ctx-undo');
const ctxRedo = document.getElementById('ctx-redo');
const ctxCopy = document.getElementById('ctx-copy');
const ctxPaste = document.getElementById('ctx-paste');
const ctxGroup = document.getElementById('ctx-group');
const ctxUngroup = document.getElementById('ctx-ungroup');
const ctxDelete = document.getElementById('ctx-delete');

function groupSelected() {
  const active = canvas.getActiveObject();
  if (!active || active.type !== 'activeSelection') return;
  const group = active.toGroup();
  group.set({
    name: 'Group',
    ratioLocked: true,
    lockUniScaling: true
  });
  applyBorderControls(group);
  enforceLayerOrder();
  canvas.setActiveObject(group);
  canvas.requestRenderAll();
  saveState();
  updatePropertiesPanel();
  updateContextMenuState();
}

function ungroupSelected() {
  const active = canvas.getActiveObject();
  if (!active || active.type !== 'group') return;
  const selection = active.toActiveSelection();
  selection.forEachObject((obj) => {
    applyBorderControls(obj);
  });
  enforceLayerOrder();
  canvas.requestRenderAll();
  saveState();
  updatePropertiesPanel();
  updateContextMenuState();
}

function hideContextMenu() {
  if (ctxMenu) ctxMenu.style.display = 'none';
}

function updateHistoryButtons() {
  const canUndo = undoStack.length > 1;
  const canRedo = redoStack.length > 0;
  const hasObjects = canvas.getObjects().length > 0;
  if (btnUndo) btnUndo.disabled = !canUndo;
  if (btnRedo) btnRedo.disabled = !canRedo;
  if (btnReset) btnReset.disabled = !hasObjects;
  if (ctxUndo) ctxUndo.disabled = !canUndo;
  if (ctxRedo) ctxRedo.disabled = !canRedo;
}

function updateContextMenuState() {
  const active = canvas.getActiveObject();
  const hasSelection = !!active;
  const canGroup = !!(active && active.type === 'activeSelection');
  const canUngroup = !!(active && active.type === 'group');
  const canUndo = undoStack.length > 1;
  const canRedo = redoStack.length > 0;
  if (ctxUndo) ctxUndo.disabled = !canUndo;
  if (ctxRedo) ctxRedo.disabled = !canRedo;
  if (ctxCopy) ctxCopy.disabled = !hasSelection;
  if (ctxPaste) ctxPaste.disabled = !clipboard;
  if (ctxGroup) ctxGroup.disabled = !canGroup;
  if (ctxUngroup) ctxUngroup.disabled = !canUngroup;
  if (ctxDelete) ctxDelete.disabled = !hasSelection;
}

canvas.upperCanvasEl.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const pointer = canvas.getPointer(e);
  lastRightClickPointer = pointer;
  const target = canvas.findTarget(e);
  const currentActive = canvas.getActiveObject();
  if (currentActive && currentActive.type === 'activeSelection' && currentActive.containsPoint(pointer)) {
    // Keep the multi-selection intact so Group is available
  } else if (target) {
    if (canvas.getActiveObject() !== target) {
      canvas.setActiveObject(target);
      canvas.requestRenderAll();
      updatePropertiesPanel();
    }
  } else {
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    updatePropertiesPanel();
  }
  updateContextMenuState();

  const menuW = 160;
  const menuH = 120;
  const posX = (e.clientX + menuW > window.innerWidth) ? (window.innerWidth - menuW - 8) : e.clientX;
  const posY = (e.clientY + menuH > window.innerHeight) ? (window.innerHeight - menuH - 8) : e.clientY;
  ctxMenu.style.left = `${posX}px`;
  ctxMenu.style.top = `${posY}px`;
  ctxMenu.style.display = 'block';
});

document.addEventListener('pointerdown', (e) => {
  if (ctxMenu && !ctxMenu.contains(e.target)) {
    hideContextMenu();
  }
});

window.addEventListener('resize', hideContextMenu);
window.addEventListener('scroll', hideContextMenu, true);

if (btnUndo) {
  btnUndo.addEventListener('click', undo);
}

if (btnRedo) {
  btnRedo.addEventListener('click', redo);
}

if (btnReset) {
  btnReset.addEventListener('click', resetCanvas);
}

if (ctxUndo) {
  ctxUndo.addEventListener('click', () => {
    undo();
    hideContextMenu();
  });
}

if (ctxRedo) {
  ctxRedo.addEventListener('click', () => {
    redo();
    hideContextMenu();
  });
}

if (ctxCopy) {
  ctxCopy.addEventListener('click', () => {
    copyObject();
    hideContextMenu();
  });
}

if (ctxPaste) {
  ctxPaste.addEventListener('click', () => {
    pasteObject(lastRightClickPointer?.x, lastRightClickPointer?.y);
    hideContextMenu();
  });
}

if (ctxGroup) {
  ctxGroup.addEventListener('click', () => {
    groupSelected();
    hideContextMenu();
  });
}

if (ctxUngroup) {
  ctxUngroup.addEventListener('click', () => {
    ungroupSelected();
    hideContextMenu();
  });
}

if (ctxDelete) {
  ctxDelete.addEventListener('click', () => {
    deleteSelected();
    hideContextMenu();
  });
}

const noSel = document.getElementById('no-selection');
const selProp = document.getElementById('selection-properties');
const propName = document.getElementById('prop-name');
const propShapeType = document.getElementById('prop-shape-type');
const shapeTypeGroup = document.getElementById('prop-shape-type-group');
const dimensionsGroup = document.getElementById('prop-dimensions-group');
const textGroup = document.getElementById('prop-text-group');
const propText = document.getElementById('prop-text');
const propFontSize = document.getElementById('prop-font-size');
const propTextAlign = document.getElementById('prop-text-align');
const propTextColor = document.getElementById('prop-text-color');
const propTextBg = document.getElementById('prop-text-bg');
const presetGroup = document.getElementById('prop-preset-group');
const propPreview = document.getElementById('prop-preview');
const propWidth = document.getElementById('prop-width');
const propLength = document.getElementById('prop-length');
const propSides = document.getElementById('prop-sides');
const sidesGroup = document.getElementById('prop-sides-group');
const tableGroup = document.getElementById('prop-table-group');
const propSeatLimit = document.getElementById('prop-seat-limit');
const propSeatCount = document.getElementById('prop-seat-count');
const doorGroup = document.getElementById('prop-door-group');
const propDoorStyle = document.getElementById('prop-door-style');
const propDoorSwing = document.getElementById('prop-door-swing');
const rotationGroup = document.getElementById('prop-rotation-group');
const propRotation = document.getElementById('prop-rotation');
const propRatioLock = document.getElementById('prop-ratio-lock');
const ratioGroup = document.getElementById('prop-ratio-group');

function updatePreview(active) {
  if (!propPreview || !active) return;
  const maxW = 24, maxH = 16;
  if (active.role === 'person') {
    propPreview.innerHTML = `<svg width="${maxW}" height="${maxH}" viewBox="0 0 ${maxW} ${maxH}" fill="none"><ellipse cx="${maxW / 2}" cy="11" rx="7" ry="4" fill="#ede9fe" stroke="#5b21b6" stroke-width="1.2"/><circle cx="${maxW / 2}" cy="5" r="3" fill="#ede9fe" stroke="#5b21b6" stroke-width="1.2"/></svg>`;
  } else if (active.type === 'group') {
    propPreview.innerHTML = `<svg width="${maxW}" height="${maxH}" viewBox="0 0 ${maxW} ${maxH}" fill="none"><rect x="3" y="3" width="10" height="10" fill="#f8fafc" stroke="#475569" stroke-width="1.2"/><circle cx="16" cy="8" r="5" fill="#f8fafc" stroke="#475569" stroke-width="1.2"/></svg>`;
  } else if (active.type === 'polygon') {
    const w = active.width * active.scaleX;
    const h = active.height * active.scaleY;
    const scale = Math.min((maxW - 2) / w, (maxH - 2) / h);
    const pw = Math.max(6, Math.round(w * scale));
    const ph = Math.max(6, Math.round(h * scale));
    const pts = getRegularPolygonPoints(active.sides || 4, pw, ph);
    const cx = maxW / 2;
    const cy = maxH / 2;
    const svgPts = pts.map(p => `${(cx + p.x).toFixed(1)},${(cy + p.y).toFixed(1)}`).join(' ');
    propPreview.innerHTML = `<svg width="${maxW}" height="${maxH}" viewBox="0 0 ${maxW} ${maxH}" fill="none"><polygon points="${svgPts}" fill="#f8fafc" stroke="#475569" stroke-width="1.2"/></svg>`;
  } else if (active.type === 'ellipse') {
    const w = active.rx * 2 * active.scaleX;
    const h = active.ry * 2 * active.scaleY;
    const scale = Math.min((maxW - 2) / w, (maxH - 2) / h);
    const prx = Math.max(2, (w * scale - 1) / 2);
    const pry = Math.max(2, (h * scale - 1) / 2);
    propPreview.innerHTML = `<svg width="${maxW}" height="${maxH}" viewBox="0 0 ${maxW} ${maxH}" fill="none"><ellipse cx="${maxW / 2}" cy="${maxH / 2}" rx="${prx}" ry="${pry}" fill="#f8fafc" stroke="#475569" stroke-width="1.2"/></svg>`;
  } else if (active.type === 'textbox') {
    propPreview.innerHTML = `<svg width="${maxW}" height="${maxH}" viewBox="0 0 ${maxW} ${maxH}" fill="none"><rect x="2" y="1" width="${maxW - 4}" height="${maxH - 2}" rx="2" fill="#f8fafc" stroke="#475569" stroke-width="1.2" stroke-dasharray="2.5 1.5"/><path d="M8 5H16M12 5V11" stroke="#475569" stroke-width="1.4" stroke-linecap="round"/></svg>`;
  }
}

function setShapeDimension(active, isWidth, val) {
  if (active.type === 'polygon') {
    if (active.ratioLocked !== false) {
      const currentW = active.width * active.scaleX;
      const currentH = active.height * active.scaleY;
      const ratio = currentW > 0 ? (currentH / currentW) : 1;
      let wVal = isWidth ? val : (ratio > 0 ? val / ratio : val);
      let hVal = isWidth ? val * ratio : val;
      if (wVal > CANVAS_BASE_WIDTH) {
        wVal = CANVAS_BASE_WIDTH;
        hVal = wVal * ratio;
      }
      if (hVal > CANVAS_BASE_HEIGHT) {
        hVal = CANVAS_BASE_HEIGHT;
        wVal = ratio > 0 ? hVal / ratio : hVal;
      }
      wVal = Math.max(20, Math.round(wVal));
      hVal = Math.max(20, Math.round(hVal));
      const pts = getRegularPolygonPoints(active.sides || 4, wVal, hVal);
      active.set({
        points: pts,
        width: wVal,
        height: hVal,
        scaleX: 1,
        scaleY: 1,
        pathOffset: { x: 0, y: 0 }
      });
      if (document.activeElement !== propWidth) propWidth.value = formatUnits(pxToUnits(wVal));
      if (document.activeElement !== propLength) propLength.value = formatUnits(pxToUnits(hVal));
    } else {
      const wVal = isWidth ? val : Math.round(active.width * active.scaleX);
      const hVal = isWidth ? Math.round(active.height * active.scaleY) : val;
      const pts = getRegularPolygonPoints(active.sides || 4, wVal, hVal);
      active.set({
        points: pts,
        width: wVal,
        height: hVal,
        scaleX: 1,
        scaleY: 1,
        pathOffset: { x: 0, y: 0 }
      });
    }
  } else if (active.type === 'ellipse') {
    if (active.ratioLocked !== false) {
      const currentW = active.rx * 2 * active.scaleX;
      const currentH = active.ry * 2 * active.scaleY;
      const ratio = currentW > 0 ? (currentH / currentW) : 1;
      let wVal = isWidth ? val : (ratio > 0 ? val / ratio : val);
      let hVal = isWidth ? val * ratio : val;
      if (wVal > CANVAS_BASE_WIDTH) {
        wVal = CANVAS_BASE_WIDTH;
        hVal = wVal * ratio;
      }
      if (hVal > CANVAS_BASE_HEIGHT) {
        hVal = CANVAS_BASE_HEIGHT;
        wVal = ratio > 0 ? hVal / ratio : hVal;
      }
      wVal = Math.max(20, Math.round(wVal));
      hVal = Math.max(20, Math.round(hVal));
      active.set({
        rx: wVal / 2,
        ry: hVal / 2,
        scaleX: 1,
        scaleY: 1
      });
      if (document.activeElement !== propWidth) propWidth.value = formatUnits(pxToUnits(wVal));
      if (document.activeElement !== propLength) propLength.value = formatUnits(pxToUnits(hVal));
    } else {
      active.set(isWidth ? 'rx' : 'ry', val / 2);
      active.set(isWidth ? 'scaleX' : 'scaleY', 1);
    }
  } else if (active.type === 'textbox') {
    if (isWidth) {
      const minW = Math.max(40, active.getMinWidth());
      const newW = Math.max(minW, Math.min(CANVAS_BASE_WIDTH, Math.round(val)));
      active.set({ width: newW, scaleX: 1, scaleY: 1 });
      active.initDimensions();
      if (document.activeElement !== propWidth) propWidth.value = formatUnits(pxToUnits(active.width));
      if (document.activeElement !== propLength) propLength.value = formatUnits(pxToUnits(active.height));
    } else {
      active.initDimensions();
      const minH = active.calcTextHeight();
      const newH = Math.max(minH, Math.min(CANVAS_BASE_HEIGHT, Math.round(val)));
      active.set({ boxHeight: newH > minH ? newH : 0, scaleX: 1, scaleY: 1 });
      active.initDimensions();
      if (document.activeElement !== propLength) propLength.value = formatUnits(pxToUnits(active.height));
    }
  } else if (active.type === 'group') {
    const baseW = Math.max(1, active.width);
    const baseH = Math.max(1, active.height);
    if (active.ratioLocked !== false) {
      const currentW = baseW * active.scaleX;
      const currentH = baseH * active.scaleY;
      const ratio = currentW > 0 ? (currentH / currentW) : 1;
      let wVal = isWidth ? val : (ratio > 0 ? val / ratio : val);
      let hVal = isWidth ? val * ratio : val;
      if (wVal > CANVAS_BASE_WIDTH) {
        wVal = CANVAS_BASE_WIDTH;
        hVal = wVal * ratio;
      }
      if (hVal > CANVAS_BASE_HEIGHT) {
        hVal = CANVAS_BASE_HEIGHT;
        wVal = ratio > 0 ? hVal / ratio : hVal;
      }
      wVal = Math.max(20, wVal);
      hVal = Math.max(20, hVal);
      active.set({ scaleX: wVal / baseW, scaleY: hVal / baseH });
      if (document.activeElement !== propWidth) propWidth.value = formatUnits(pxToUnits(wVal));
      if (document.activeElement !== propLength) propLength.value = formatUnits(pxToUnits(hVal));
    } else {
      const clamped = Math.max(20, Math.min(isWidth ? CANVAS_BASE_WIDTH : CANVAS_BASE_HEIGHT, val));
      active.set(isWidth ? 'scaleX' : 'scaleY', clamped / (isWidth ? baseW : baseH));
    }
  }
  active.setCoords();
  if (isBorderObject(active)) {
    snapToBorder(active, null, active.borderSide || null);
  } else {
    clampToBounds(active);
  }
  if (active.role === 'table') {
    arrangeChairsAroundTable(active);
  }
  canvas.requestRenderAll();
  updatePreview(active);
}

function setPolygonSides(active, val) {
  if (active.type !== 'polygon') return;
  active.sides = val;
  const w = Math.round(active.width * active.scaleX);
  const h = Math.round(active.height * active.scaleY);
  const pts = getRegularPolygonPoints(val, w, h);
  active.set({
    points: pts,
    width: w,
    height: h,
    scaleX: 1,
    scaleY: 1,
    pathOffset: { x: 0, y: 0 }
  });
  active.setCoords();
  if (isBorderObject(active)) {
    snapToBorder(active, null, active.borderSide || null);
  } else {
    clampToBounds(active);
  }
  if (active.role === 'table') {
    arrangeChairsAroundTable(active);
  }
  canvas.requestRenderAll();
  updatePreview(active);
}

function bindNumericInput(input, getBounds, onApply) {
  if (!input) return;
  function handle(finalize) {
    const active = canvas.getActiveObject();
    if (!active) return;
    const { min, max } = getBounds(active);
    let val = parseFloat(input.value);
    if (isNaN(val)) {
      if (finalize) {
        input.value = min;
        onApply(active, min);
      }
      return;
    }
    if (val > max) {
      val = max;
      input.value = max;
    }
    if (finalize && val < min) {
      val = min;
      input.value = min;
    }
    if (val >= min) onApply(active, val);
  }
  input.addEventListener('input', () => handle(false));
  input.addEventListener('change', () => {
    handle(true);
    saveState();
  });
}

bindNumericInput(
  propWidth,
  () => ({ min: Math.max(0.2, formatUnits(pxToUnits(15))), max: roomWidth }),
  (active, unitVal) => setShapeDimension(active, true, unitsToPx(unitVal))
);
bindNumericInput(
  propLength,
  () => ({ min: Math.max(0.2, formatUnits(pxToUnits(15))), max: roomLength }),
  (active, unitVal) => setShapeDimension(active, false, unitsToPx(unitVal))
);
bindNumericInput(
  propSides,
  () => ({ min: 3, max: 20 }),
  (active, val) => setPolygonSides(active, Math.round(val))
);

if (propName) {
  propName.addEventListener('input', () => {
    const active = canvas.getActiveObject();
    if (!active) return;
    active.name = propName.value;
  });

  propName.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active) return;
    const trimmed = propName.value.trim();
    const fallback = active.type === 'textbox' ? 'Text' : (active.type === 'polygon' ? 'Polygon' : 'Circle');
    active.name = trimmed || fallback;
    propName.value = active.name;
    saveState();
  });

  propName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      propName.blur();
    }
  });
}

if (propRatioLock) {
  propRatioLock.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active) return;
    active.ratioLocked = propRatioLock.checked;
    active.lockUniScaling = propRatioLock.checked;
    saveState();
  });
}

if (propShapeType) {
  propShapeType.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active || active.type === 'activeSelection') return;

    const targetType = propShapeType.value;
    const isCurrentlyPolygon = active.type === 'polygon';
    if ((targetType === 'polygon' && isCurrentlyPolygon) || (targetType === 'circle' && !isCurrentlyPolygon)) {
      return;
    }

    const w = Math.round((isCurrentlyPolygon ? active.width : active.rx * 2) * active.scaleX);
    const h = Math.round((isCurrentlyPolygon ? active.height : active.ry * 2) * active.scaleY);
    const currentName = active.name || '';
    const isDefaultName = !currentName || currentName === 'Polygon' || currentName === 'Circle' || currentName === 'Shape';
    const nextName = isDefaultName ? (targetType === 'polygon' ? 'Polygon' : 'Circle') : currentName;

    const replacement = createShape(active.left, active.top, {
      shapeType: targetType,
      width: w,
      height: h,
      sides: active.sides || 4,
      name: nextName,
      ratioLocked: active.ratioLocked !== false,
      angle: active.angle || 0,
      role: active.role,
      tableId: active.tableId,
      seatLimit: active.seatLimit,
      fill: active.fill
    });

    const idx = canvas.getObjects().indexOf(active);
    canvas.remove(active);
    canvas.insertAt(replacement, idx >= 0 ? idx : canvas.getObjects().length);
    clampToBounds(replacement);
    if (replacement.role === 'table') {
      arrangeChairsAroundTable(replacement);
    }
    enforceLayerOrder();
    canvas.setActiveObject(replacement);
    canvas.requestRenderAll();
    updatePropertiesPanel();
    saveState();
  });
}

if (propRotation) {
  const applyRotation = () => {
    const active = canvas.getActiveObject();
    if (!active) return;
    const raw = parseFloat(propRotation.value);
    if (isNaN(raw)) return;
    const normalized = ((raw % 360) + 360) % 360;
    active.set('angle', normalized);
    active.setCoords();
    clampToBounds(active);
    if (active.role === 'table') {
      arrangeChairsAroundTable(active);
    }
    canvas.requestRenderAll();
  };
  propRotation.addEventListener('input', applyRotation);
  propRotation.addEventListener('change', () => {
    applyRotation();
    saveState();
  });
}

if (propText) {
  propText.addEventListener('input', () => {
    const active = canvas.getActiveObject();
    if (!active || active.type !== 'textbox') return;
    active.set('text', propText.value);
    if (!enforceTextboxVerticalLimit(active)) {
      propText.value = active.text || '';
    }
    active.setCoords();
    clampToBounds(active);
    canvas.requestRenderAll();
  });
  propText.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active || active.type !== 'textbox') return;
    if (!propText.value.trim()) {
      propText.value = 'Text';
      active.set('text', 'Text');
    }
    enforceTextboxVerticalLimit(active);
    canvas.requestRenderAll();
    saveState();
  });
}

if (propFontSize) {
  const applyFontSize = (finalize) => {
    const active = canvas.getActiveObject();
    if (!active || active.type !== 'textbox') return;
    let val = parseInt(propFontSize.value, 10);
    if (isNaN(val)) {
      if (finalize) {
        val = 16;
        propFontSize.value = '16';
      } else {
        return;
      }
    }
    const prevFontSize = active.fontSize || 16;
    val = Math.max(8, Math.min(120, val));
    active.set('fontSize', val);
    active.initDimensions();
    if (active.height * (active.scaleY || 1) > CANVAS_BASE_HEIGHT) {
      active.set('fontSize', prevFontSize);
      active.initDimensions();
      if (finalize) propFontSize.value = String(prevFontSize);
      return;
    }
    if (finalize) propFontSize.value = String(val);
    active.setCoords();
    clampToBounds(active);
    canvas.requestRenderAll();
  };
  propFontSize.addEventListener('input', () => applyFontSize(false));
  propFontSize.addEventListener('change', () => {
    applyFontSize(true);
    saveState();
  });
}

if (propTextAlign) {
  propTextAlign.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active || active.type !== 'textbox') return;
    active.set('textAlign', propTextAlign.value);
    canvas.requestRenderAll();
    saveState();
  });
}

if (propTextColor) {
  propTextColor.addEventListener('input', () => {
    const active = canvas.getActiveObject();
    if (!active || active.type !== 'textbox') return;
    active.set('fill', propTextColor.value);
    canvas.requestRenderAll();
  });
  propTextColor.addEventListener('change', () => saveState());
}

if (propTextBg) {
  propTextBg.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active || active.type !== 'textbox') return;
    active.set('backgroundColor', propTextBg.checked ? 'rgba(255, 255, 255, 0.9)' : '');
    canvas.requestRenderAll();
    saveState();
  });
}

if (propSeatLimit) {
  const applySeatLimit = (finalize) => {
    const active = canvas.getActiveObject();
    if (!active || active.role !== 'table') return;
    let val = parseInt(propSeatLimit.value, 10);
    if (isNaN(val)) {
      if (finalize) {
        val = 6;
        propSeatLimit.value = '6';
      } else {
        return;
      }
    }
    val = Math.max(1, Math.min(20, val));
    if (finalize) propSeatLimit.value = String(val);
    active.seatLimit = val;
    const seated = getSeatedChairs(active.tableId);
    if (seated.length > val) {
      seated.slice(val).forEach((chair) => {
        chair.tableId = null;
      });
    }
    arrangeChairsAroundTable(active);
    if (propSeatCount) {
      const nextCount = getSeatedChairs(active.tableId).length;
      propSeatCount.textContent = `Seated: ${nextCount} / ${val}`;
    }
    canvas.requestRenderAll();
  };
  propSeatLimit.addEventListener('input', () => applySeatLimit(false));
  propSeatLimit.addEventListener('change', () => {
    applySeatLimit(true);
    saveState();
  });
}

if (propDoorStyle) {
  propDoorStyle.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active || active.role !== 'entrance') return;
    const style = propDoorStyle.value;
    active.doorStyle = (style === 'double' || style === 'none') ? style : 'single';
    if (propDoorSwing) {
      propDoorSwing.disabled = active.doorStyle === 'none';
    }
    if (active.doorStyle === 'double' && active.width < metersToPx(1.2)) {
      const nextW = metersToPx(1.6);
      const pts = getRegularPolygonPoints(4, nextW, active.height);
      active.set({ points: pts, width: nextW, scaleX: 1, scaleY: 1, pathOffset: { x: 0, y: 0 } });
      snapToBorder(active, null, active.borderSide || null);
      if (document.activeElement !== propWidth) propWidth.value = formatUnits(pxToUnits(nextW));
    }
    canvas.requestRenderAll();
    saveState();
  });
}

if (propDoorSwing) {
  propDoorSwing.addEventListener('change', () => {
    const active = canvas.getActiveObject();
    if (!active || active.role !== 'entrance') return;
    active.swing = propDoorSwing.value === 'out' ? 'out' : 'in';
    canvas.requestRenderAll();
    saveState();
  });
}

function updatePropertiesPanel() {
  const active = canvas.getActiveObject();
  if (!noSel || !selProp) return;

  const isSingle = active && active.type !== 'activeSelection';
  noSel.style.display = isSingle ? 'none' : 'block';
  selProp.style.display = isSingle ? 'flex' : 'none';
  if (!isSingle) return;

  const isText = active.type === 'textbox';
  const isGroup = active.type === 'group';
  const isTable = active.role === 'table';
  const isChair = active.role === 'chair';
  const isPerson = active.role === 'person';
  const isBorder = isBorderObject(active);
  const isPolygon = active.type === 'polygon';
  const isCircle = active.type === 'ellipse';

  if (document.activeElement !== propName) {
    propName.value = active.name || (isText ? 'Text' : (isGroup ? 'Group' : (isTable ? 'Table' : (isChair ? 'Chair' : (isPerson ? 'Person' : (active.role === 'entrance' ? 'Entrance' : (active.role === 'window' ? 'Window' : (isPolygon ? 'Polygon' : 'Circle'))))))));
  }

  if (shapeTypeGroup) shapeTypeGroup.style.display = (isText || isBorder || isGroup || isPerson) ? 'none' : 'flex';
  if (dimensionsGroup) dimensionsGroup.style.display = 'flex';
  if (textGroup) textGroup.style.display = isText ? 'flex' : 'none';
  if (tableGroup) tableGroup.style.display = isTable ? 'flex' : 'none';
  if (doorGroup) doorGroup.style.display = active.role === 'entrance' ? 'flex' : 'none';
  if (rotationGroup) rotationGroup.style.display = isBorder ? 'none' : 'flex';
  if (presetGroup) presetGroup.style.display = (isText || isTable || isChair || isPerson || isBorder) ? 'none' : 'flex';

  const w = (isCircle ? active.rx * 2 : active.width) * active.scaleX;
  const h = (isCircle ? active.ry * 2 : active.height) * active.scaleY;
  if (document.activeElement !== propWidth) propWidth.value = formatUnits(pxToUnits(w));
  if (document.activeElement !== propLength) propLength.value = formatUnits(pxToUnits(h));

  if (isText) {
    if (sidesGroup) sidesGroup.style.display = 'none';
    if (ratioGroup) ratioGroup.style.display = 'none';
    if (propText && document.activeElement !== propText) {
      propText.value = active.text || '';
    }
    if (propFontSize && document.activeElement !== propFontSize) {
      propFontSize.value = Math.round(active.fontSize || 16);
    }
    if (propTextAlign) {
      propTextAlign.value = active.textAlign || 'center';
    }
    if (propTextColor) {
      propTextColor.value = typeof active.fill === 'string' && active.fill.startsWith('#') ? active.fill : '#24222d';
    }
    if (propTextBg) {
      propTextBg.checked = Boolean(active.backgroundColor);
    }
  } else {
    if (propShapeType) {
      propShapeType.value = isPolygon ? 'polygon' : 'circle';
    }

    if (sidesGroup) sidesGroup.style.display = (isPolygon && !isBorder && !isPerson) ? 'flex' : 'none';
    if (ratioGroup) ratioGroup.style.display = isBorder ? 'none' : 'flex';

    if (isTable) {
      const limit = Number(active.seatLimit) || 6;
      if (propSeatLimit && document.activeElement !== propSeatLimit) {
        propSeatLimit.value = limit;
      }
      if (propSeatCount) {
        const seatedCount = getSeatedChairs(active.tableId).length;
        propSeatCount.textContent = `Seated: ${seatedCount} / ${limit}`;
      }
    }

    if (active.role === 'entrance') {
      const style = (active.doorStyle === 'double' || active.doorStyle === 'none') ? active.doorStyle : 'single';
      if (propDoorStyle) propDoorStyle.value = style;
      if (propDoorSwing) {
        propDoorSwing.value = active.swing === 'out' ? 'out' : 'in';
        propDoorSwing.disabled = style === 'none';
      }
    }

    if (isPolygon && propSides) {
      if (active.sides === undefined) active.sides = 4;
      if (document.activeElement !== propSides) {
        propSides.value = active.sides;
      }
    }

    if (propRatioLock) {
      if (active.ratioLocked === undefined) {
        active.ratioLocked = true;
        active.lockUniScaling = true;
      }
      propRatioLock.checked = active.ratioLocked !== false;
    }
  }

  if (propRotation && document.activeElement !== propRotation) {
    propRotation.value = Math.round((((active.angle || 0) % 360) + 360) % 360);
  }

  updatePreview(active);
}

function getRegularPolygonPoints(sides, width, height) {
  const points = [];
  const angleStep = (2 * Math.PI) / sides;
  const startAngle = (sides % 2 === 0) ? (-Math.PI / 2 + Math.PI / sides) : (-Math.PI / 2);
  const raw = [];
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < sides; i++) {
    const angle = startAngle + i * angleStep;
    const u = Math.cos(angle);
    const v = Math.sin(angle);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    raw.push({ u, v });
  }
  const spanU = maxU - minU || 1;
  const spanV = maxV - minV || 1;
  const midU = (maxU + minU) / 2;
  const midV = (maxV + minV) / 2;
  for (let i = 0; i < sides; i++) {
    points.push({
      x: ((raw[i].u - midU) / spanU) * width,
      y: ((raw[i].v - midV) / spanV) * height
    });
  }
  return points;
}

function createShape(x, y, config = {}) {
  const angle = Number(config.rotation ?? config.angle ?? 0);

  if (config.shapeType === 'text') {
    const tb = new fabric.Textbox(config.text || 'Text', {
      left: x,
      top: y,
      width: config.width || 160,
      boxHeight: config.boxHeight || 0,
      angle,
      originX: 'center',
      originY: 'center',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      fontSize: Number(config.fontSize) || 16,
      fill: config.fill || '#24222d',
      textAlign: config.textAlign || 'center',
      backgroundColor: config.backgroundColor !== undefined ? config.backgroundColor : 'rgba(255, 255, 255, 0.9)',
      editable: true,
      objectCaching: false,
      name: config.name || 'Text'
    });
    tb.setControlsVisibility({ mt: true, mb: true });
    return tb;
  }

  if (config.shapeType === 'round-table') {
    const diameter = config.width || metersToPx(1.52);
    return new fabric.Ellipse({
      left: x,
      top: y,
      rx: diameter / 2,
      ry: (config.height || diameter) / 2,
      angle,
      fill: config.fill || '#f5efe6',
      stroke: '#24222d',
      strokeWidth: 1.5,
      originX: 'center',
      originY: 'center',
      objectCaching: false,
      ratioLocked: config.ratioLocked !== false,
      lockUniScaling: config.ratioLocked !== false,
      name: config.name || 'Round Table',
      role: 'table',
      tableId: config.tableId || generateTableId(),
      seatLimit: Number(config.seatLimit) || 8
    });
  }

  if (config.shapeType === 'banquet-table' || config.shapeType === 'table') {
    const width = config.width || metersToPx(2.44);
    const height = config.height || metersToPx(0.76);
    const pts = getRegularPolygonPoints(4, width, height);
    return new fabric.Polygon(pts, {
      left: x,
      top: y,
      width,
      height,
      angle,
      fill: config.fill || '#f5efe6',
      stroke: '#24222d',
      strokeWidth: 1.5,
      originX: 'center',
      originY: 'center',
      objectCaching: false,
      ratioLocked: config.ratioLocked === true,
      lockUniScaling: config.ratioLocked === true,
      name: config.name || 'Banquet Table',
      sides: 4,
      role: 'table',
      tableId: config.tableId || generateTableId(),
      seatLimit: Number(config.seatLimit) || 8,
      pathOffset: { x: 0, y: 0 }
    });
  }

  if (config.shapeType === 'chair') {
    const size = metersToPx(0.45);
    const width = config.width || size;
    const height = config.height || size;
    const pts = getRegularPolygonPoints(4, width, height);
    const chairObj = new fabric.Polygon(pts, {
      left: x,
      top: y,
      width,
      height,
      angle,
      fill: config.fill || '#e2e8f0',
      stroke: '#24222d',
      strokeWidth: 1.5,
      originX: 'center',
      originY: 'center',
      objectCaching: false,
      ratioLocked: true,
      lockUniScaling: true,
      name: config.name || 'Chair',
      sides: 4,
      role: 'chair',
      tableId: config.tableId || null,
      chairId: config.chairId || generateChairId(),
      pathOffset: { x: 0, y: 0 }
    });
    applyBorderControls(chairObj);
    return chairObj;
  }

  if (config.shapeType === 'person') {
    const width = config.width || metersToPx(0.5);
    const height = config.height || metersToPx(0.32);
    const pts = getRegularPolygonPoints(4, width, height);
    const personObj = new fabric.Polygon(pts, {
      left: x,
      top: y,
      width,
      height,
      angle,
      fill: '#ede9fe',
      stroke: '#5b21b6',
      strokeWidth: 1.5,
      originX: 'center',
      originY: 'center',
      objectCaching: false,
      ratioLocked: true,
      lockUniScaling: true,
      name: config.name || 'Person',
      sides: 4,
      role: 'person',
      pathOffset: { x: 0, y: 0 }
    });
    applyBorderControls(personObj);
    return personObj;
  }

  if (config.shapeType === 'entrance' || config.shapeType === 'window') {
    const isEntrance = config.shapeType === 'entrance';
    const width = config.width || metersToPx(isEntrance ? 1.0 : 1.5);
    const height = config.height || Math.max(10, Math.round(metersToPx(0.2)));
    const pts = getRegularPolygonPoints(4, width, height);
    const borderObj = new fabric.Polygon(pts, {
      left: x,
      top: y,
      width,
      height,
      angle: 0,
      fill: config.fill || (isEntrance ? '#ffffff' : '#e0f2fe'),
      stroke: isEntrance ? '#166534' : '#0284c7',
      strokeWidth: 1.5,
      originX: 'center',
      originY: 'center',
      objectCaching: false,
      ratioLocked: false,
      lockUniScaling: false,
      name: config.name || (isEntrance ? 'Entrance' : 'Window'),
      sides: 4,
      role: config.shapeType,
      borderSide: config.borderSide || 'top',
      doorStyle: config.doorStyle || 'single',
      swing: config.swing || 'in',
      pathOffset: { x: 0, y: 0 }
    });
    applyBorderControls(borderObj);
    return borderObj;
  }

  const shapeType = config.shapeType === 'circle' ? 'circle' : 'polygon';
  const width = config.width || (shapeType === 'circle' ? 60 : 70);
  const height = config.height || (shapeType === 'circle' ? 60 : 70);
  const ratioLocked = config.ratioLocked !== false;
  const roleProps = {};
  if (config.role) roleProps.role = config.role;
  if (config.tableId !== undefined) roleProps.tableId = config.tableId;
  if (config.seatLimit !== undefined) roleProps.seatLimit = config.seatLimit;

  if (shapeType === 'circle') {
    return new fabric.Ellipse({
      left: x,
      top: y,
      rx: width / 2,
      ry: height / 2,
      angle,
      fill: config.fill || '#ffffff',
      stroke: '#24222d',
      strokeWidth: 1.5,
      originX: 'center',
      originY: 'center',
      objectCaching: false,
      name: config.name || 'Circle',
      ratioLocked,
      lockUniScaling: ratioLocked,
      ...roleProps
    });
  }

  const sides = config.sides || 4;
  const pts = getRegularPolygonPoints(sides, width, height);
  return new fabric.Polygon(pts, {
    left: x,
    top: y,
    width,
    height,
    angle,
    fill: config.fill || '#ffffff',
    stroke: '#24222d',
    strokeWidth: 1.5,
    originX: 'center',
    originY: 'center',
    objectCaching: false,
    ratioLocked,
    lockUniScaling: ratioLocked,
    name: config.name || 'Polygon',
    sides,
    pathOffset: { x: 0, y: 0 },
    ...roleProps
  });
}

function createRotationControl() {
  return new fabric.Control({
    x: 0,
    y: -0.5,
    offsetX: 0,
    offsetY: -30,
    actionHandler: fabric.controlsUtils.rotationWithSnapping,
    cursorStyleHandler: fabric.controlsUtils.rotationStyleHandler,
    withConnection: false,
    actionName: 'rotate',
    positionHandler: function(dim, finalMatrix, fabricObject) {
      if (!canvas._currentTransform || canvas._currentTransform.action !== 'rotate') {
        const candidates = [
          { x: 0, y: -0.5, offsetX: 0, offsetY: -30 },
          { x: 0, y: 0.5, offsetX: 0, offsetY: 30 },
          { x: 0.5, y: 0, offsetX: 30, offsetY: 0 },
          { x: -0.5, y: 0, offsetX: -30, offsetY: 0 }
        ];
        const pad = 12;
        let bestCandidate = candidates[0];
        let bestDist = -Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i];
          const pt = fabric.util.transformPoint({
            x: c.x * dim.x + c.offsetX,
            y: c.y * dim.y + c.offsetY
          }, finalMatrix);
          const dist = Math.min(
            pt.x - pad,
            CANVAS_BASE_WIDTH - pad - pt.x,
            pt.y - pad,
            CANVAS_BASE_HEIGHT - pad - pt.y
          );
          if (dist >= 0) {
            bestCandidate = c;
            break;
          }
          if (dist > bestDist) {
            bestDist = dist;
            bestCandidate = c;
          }
        }
        this.x = bestCandidate.x;
        this.y = bestCandidate.y;
        this.offsetX = bestCandidate.offsetX;
        this.offsetY = bestCandidate.offsetY;
      }
      this.edge = fabric.util.transformPoint({
        x: this.x * dim.x,
        y: this.y * dim.y
      }, finalMatrix);
      return fabric.util.transformPoint({
        x: this.x * dim.x + this.offsetX,
        y: this.y * dim.y + this.offsetY
      }, finalMatrix);
    },
    render: function(ctx, left, top, styleOverride, fabricObject) {
      styleOverride = styleOverride || {};
      const edge = this.edge || fabricObject.getPointByOrigin(
        this.x === 0 ? 'center' : (this.x > 0 ? 'right' : 'left'),
        this.y === 0 ? 'center' : (this.y > 0 ? 'bottom' : 'top')
      );

      ctx.save();
      ctx.strokeStyle = styleOverride.borderColor || fabricObject.borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(edge.x, edge.y);
      ctx.lineTo(left, top);
      ctx.stroke();
      ctx.restore();

      fabric.controlsUtils.renderCircleControl.call(this, ctx, left, top, styleOverride, fabricObject);
    }
  });
}

function getShapeBounds(target) {
  const strokeOffset = (target.stroke && target.strokeWidth) ? target.strokeWidth / 2 : 0;

  if (target.type === 'ellipse') {
    const center = target.getCenterPoint();
    const rad = fabric.util.degreesToRadians(target.angle || 0);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const a = target.rx * target.scaleX + strokeOffset;
    const b = target.ry * target.scaleY + strokeOffset;
    const ax = Math.sqrt((a * cos) ** 2 + (b * sin) ** 2);
    const ay = Math.sqrt((a * sin) ** 2 + (b * cos) ** 2);
    return {
      left: center.x - ax,
      top: center.y - ay,
      width: ax * 2,
      height: ay * 2
    };
  }

  if (target.type === 'polygon' && target.points && target.points.length > 0) {
    const matrix = target.calcTransformMatrix();
    const pathOffsetX = target.pathOffset ? target.pathOffset.x : 0;
    const pathOffsetY = target.pathOffset ? target.pathOffset.y : 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < target.points.length; i++) {
      const p = target.points[i];
      const lx = p.x - pathOffsetX;
      const ly = p.y - pathOffsetY;
      const px = matrix[0] * lx + matrix[2] * ly + matrix[4];
      const py = matrix[1] * lx + matrix[3] * ly + matrix[5];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }

    return {
      left: minX - strokeOffset,
      top: minY - strokeOffset,
      width: (maxX - minX) + strokeOffset * 2,
      height: (maxY - minY) + strokeOffset * 2
    };
  }

  target.setCoords();
  return target.getBoundingRect(true);
}

function clampToBounds(target) {
  const bound = getShapeBounds(target);

  if (bound.width <= CANVAS_BASE_WIDTH) {
    if (bound.left < 0) {
      target.left += -bound.left;
    } else if (bound.left + bound.width > CANVAS_BASE_WIDTH) {
      target.left -= (bound.left + bound.width - CANVAS_BASE_WIDTH);
    }
  }

  if (bound.height <= CANVAS_BASE_HEIGHT) {
    if (bound.top < 0) {
      target.top += -bound.top;
    } else if (bound.top + bound.height > CANVAS_BASE_HEIGHT) {
      target.top -= (bound.top + bound.height - CANVAS_BASE_HEIGHT);
    }
  }

  target.setCoords();
}

const pageEl = document.querySelector('.page');
const floormapSelect = document.getElementById('floormap-select');
const floormapNameInput = document.getElementById('floormap-name');
const saveStatusEl = document.getElementById('save-status');
const btnNew = document.getElementById('btn-new');
const btnSave = document.getElementById('btn-save');
const btnSaveTemplate = document.getElementById('btn-save-template');
const btnExportPdf = document.getElementById('btn-export-pdf');

const initialEventId = pageEl?.dataset.eventId ? Number(pageEl.dataset.eventId) : null;
const canEditFloormap = pageEl?.dataset.canEdit !== 'false';
let currentFloormapId = pageEl?.dataset.floormapId ? Number(pageEl.dataset.floormapId) : null;
let currentIsTemplate = !initialEventId;
let hasUnsavedChanges = false;

if (!canEditFloormap && canvas) {
  canvas.selection = false;
}

function setSaveStatus(text, stateClass = '') {
  if (!saveStatusEl) return;
  saveStatusEl.textContent = text;
  saveStatusEl.className = `save-status${stateClass ? ` ${stateClass}` : ''}`;
}

function markUnsaved() {
  if (!canEditFloormap) return;
  hasUnsavedChanges = true;
  setSaveStatus('Unsaved');
}

window.addEventListener('beforeunload', (e) => {
  if (!hasUnsavedChanges) return;
  e.preventDefault();
  e.returnValue = '';
});

function syncUrlId(id) {
  const url = new URL(window.location.href);
  if (id) {
    url.searchParams.set('id', id);
  } else {
    url.searchParams.delete('id');
  }
  window.history.replaceState({}, '', url);
}

function resetHistoryToCurrent() {
  undoStack.length = 0;
  redoStack.length = 0;
  undoStack.push(JSON.stringify(getCanvasData()));
  updateHistoryButtons();
}

function finishCanvasLoad() {
  canvas.setBackgroundColor(null, () => {
    canvas.renderAll();
    isHistoryProcessing = false;
    resetHistoryToCurrent();
    updatePropertiesPanel();
    updateContextMenuState();
  });
}

async function refreshFloormapList() {
  if (!floormapSelect || initialEventId) return;
  try {
    const res = await fetch('/api/floormaps?template=true');
    if (!res.ok) return;
    const templates = await res.json();

    floormapSelect.innerHTML = '<option value="">Load template...</option>';
    templates.forEach((item) => {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.name;
      if (currentFloormapId && Number(item.id) === Number(currentFloormapId)) {
        opt.selected = true;
      }
      floormapSelect.appendChild(opt);
    });
  } catch (err) {
    console.error('Failed to load floormap list:', err);
  }
}

async function loadFloormap(id) {
  if (!id) return;
  try {
    setSaveStatus('Loading...');
    const res = await fetch(`/api/floormaps/${encodeURIComponent(id)}`);
    if (!res.ok) {
      setSaveStatus('Load failed', 'is-error');
      return;
    }

    const data = await res.json();
    const isTemplateIntoEvent = Boolean(initialEventId && data.is_template);

    if (!isTemplateIntoEvent) {
      currentFloormapId = Number(data.id);
      currentIsTemplate = Boolean(data.is_template);
      if (floormapNameInput) {
        floormapNameInput.value = data.name || 'Untitled Floor Plan';
      }
      syncUrlId(data.id);
    }

    isHistoryProcessing = true;
    canvas.discardActiveObject();
    if (data.canvas_data?.room) {
      roomWidth = Number(data.canvas_data.room.width) || 18;
      roomLength = Number(data.canvas_data.room.length) || 12;
      roomUnit = data.canvas_data.room.unit === 'ft' ? 'ft' : 'm';
      syncRoomInputs();
      recomputeRoomMetrics({ rescaleObjects: false });
    }
    canvas.loadFromJSON(data.canvas_data, () => {
      canvas.getObjects().forEach((obj) => {
        applyBorderControls(obj);
        if (!canEditFloormap) {
          obj.set({ selectable: false, evented: false });
        }
      });
      if (!canEditFloormap) {
        canvas.selection = false;
      }
      enforceLayerOrder();
      resizeCanvas();
      finishCanvasLoad();
      hasUnsavedChanges = canEditFloormap ? isTemplateIntoEvent : false;
      setSaveStatus(
        !canEditFloormap ? 'View only' : (isTemplateIntoEvent ? 'Template loaded (unsaved)' : 'Saved'),
        !canEditFloormap ? '' : (isTemplateIntoEvent ? '' : 'is-saved')
      );
      refreshObjectLists();
    });
  } catch (err) {
    console.error('Failed to load floormap:', err);
    setSaveStatus('Load failed', 'is-error');
  }
}

async function saveFloormap({ saveAsNewTemplate = false } = {}) {
  if (!canEditFloormap) return;
  const name = floormapNameInput?.value.trim() || 'Untitled Floor Plan';
  const isCreatingNew = saveAsNewTemplate || !currentFloormapId;
  const isTemplate = saveAsNewTemplate ? true : currentIsTemplate;
  const payload = {
    name,
    is_template: isTemplate,
    canvas_data: getCanvasData()
  };

  if (isCreatingNew && !isTemplate && initialEventId) {
    payload.event_id = initialEventId;
  }

  try {
    setSaveStatus('Saving...');
    const url = isCreatingNew ? '/api/floormaps' : `/api/floormaps/${encodeURIComponent(currentFloormapId)}`;
    const res = await fetch(url, {
      method: isCreatingNew ? 'POST' : 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      setSaveStatus('Save failed', 'is-error');
      return;
    }

    const saved = await res.json();
    if (!saveAsNewTemplate) {
      currentFloormapId = Number(saved.id);
      if (floormapNameInput) {
        floormapNameInput.value = saved.name;
      }
      syncUrlId(saved.id);

      if (pendingFloorplanObjectIds.size > 0) {
        await Promise.all(
          Array.from(pendingFloorplanObjectIds).map((objId) =>
            fetch(`/api/objects/${encodeURIComponent(objId)}/import`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ floormap_id: currentFloormapId })
            })
          )
        );
        pendingFloorplanObjectIds.clear();
      }
    }

    hasUnsavedChanges = false;
    setSaveStatus(saveAsNewTemplate ? 'Template saved' : 'Saved', 'is-saved');
    await refreshFloormapList();
    await refreshObjectLists();
  } catch (err) {
    console.error('Failed to save floormap:', err);
    setSaveStatus('Save failed', 'is-error');
  }
}

function startNewFloormap() {
  currentFloormapId = null;
  currentIsTemplate = !initialEventId;
  pendingFloorplanObjectIds.clear();
  roomWidth = 18;
  roomLength = 12;
  roomUnit = 'm';
  syncRoomInputs();
  recomputeRoomMetrics();
  if (floormapNameInput) floormapNameInput.value = 'Untitled Floor Plan';
  if (floormapSelect) floormapSelect.value = '';
  syncUrlId(null);

  isHistoryProcessing = true;
  canvas.discardActiveObject();
  canvas.clear();
  canvas.setBackgroundColor('#ffffff', () => {
    finishCanvasLoad();
    markUnsaved();
    hasUnsavedChanges = false;
    refreshObjectLists();
  });
}

if (initialEventId) {
  if (floormapSelect) floormapSelect.style.display = 'none';
  if (btnNew) btnNew.style.display = 'none';
} else if (btnSaveTemplate) {
  btnSaveTemplate.style.display = 'none';
}

if (floormapNameInput) floormapNameInput.addEventListener('input', markUnsaved);
if (floormapSelect) {
  floormapSelect.addEventListener('change', () => {
    if (floormapSelect.value) loadFloormap(floormapSelect.value);
  });
}
if (btnNew) btnNew.addEventListener('click', startNewFloormap);
if (btnSave) btnSave.addEventListener('click', () => saveFloormap());
if (btnSaveTemplate) btnSaveTemplate.addEventListener('click', () => saveFloormap({ saveAsNewTemplate: true }));
if (btnExportPdf) {
  btnExportPdf.addEventListener('click', () => {
    try {
      sessionStorage.setItem('venueflow_export_draft', JSON.stringify({
        name: floormapNameInput?.value.trim() || 'Untitled Floor Plan',
        canvas_data: getCanvasData(),
        floormapId: currentFloormapId || null,
        eventId: initialEventId || null
      }));
    } catch {
      // Ignore sessionStorage errors and fall back to saved floormap ID
    }
    const params = new URLSearchParams();
    if (currentFloormapId) params.set('id', String(currentFloormapId));
    if (initialEventId) params.set('eventId', String(initialEventId));
    const qs = params.toString();
    window.location.href = `/floormap/export${qs ? `?${qs}` : ''}`;
  });
}

const btnGrid = document.getElementById('btn-grid');
const btnSnap = document.getElementById('btn-snap');
const roomWidthInput = document.getElementById('room-width');
const roomLengthInput = document.getElementById('room-length');
const roomUnitSelect = document.getElementById('room-unit');

function syncRoomInputs() {
  if (roomWidthInput) roomWidthInput.value = roomWidth;
  if (roomLengthInput) roomLengthInput.value = roomLength;
  if (roomUnitSelect) roomUnitSelect.value = roomUnit;
}

if (roomWidthInput) {
  roomWidthInput.addEventListener('change', () => {
    const val = Math.min(200, Math.max(2, parseFloat(roomWidthInput.value) || 18));
    roomWidth = val;
    roomWidthInput.value = val;
    recomputeRoomMetrics();
    saveState();
  });
}

if (roomLengthInput) {
  roomLengthInput.addEventListener('change', () => {
    const val = Math.min(200, Math.max(2, parseFloat(roomLengthInput.value) || 12));
    roomLength = val;
    roomLengthInput.value = val;
    recomputeRoomMetrics();
    saveState();
  });
}

if (roomUnitSelect) {
  roomUnitSelect.addEventListener('change', () => {
    const nextUnit = roomUnitSelect.value === 'ft' ? 'ft' : 'm';
    if (nextUnit !== roomUnit) {
      const factor = nextUnit === 'ft' ? FT_PER_METER : 1 / FT_PER_METER;
      roomWidth = Number((roomWidth * factor).toFixed(1));
      roomLength = Number((roomLength * factor).toFixed(1));
      roomUnit = nextUnit;
      syncRoomInputs();
      recomputeRoomMetrics({ rescaleObjects: false });
      saveState();
    }
  });
}

if (btnGrid) {
  btnGrid.addEventListener('click', () => {
    showGrid = !showGrid;
    btnGrid.classList.toggle('is-active', showGrid);
    btnGrid.setAttribute('aria-pressed', String(showGrid));
    updateGridVisuals();
  });
}

if (btnSnap) {
  btnSnap.addEventListener('click', () => {
    snapToGrid = !snapToGrid;
    btnSnap.classList.toggle('is-active', snapToGrid);
    btnSnap.setAttribute('aria-pressed', String(snapToGrid));
  });
}

resizeCanvas();
saveState();
updateHistoryButtons();
isInitializing = false;

refreshFloormapList().then(() => {
  if (currentFloormapId) {
    loadFloormap(currentFloormapId);
  } else {
    refreshObjectLists();
  }
});

const sidebarTabs = document.querySelectorAll('.sidebar-tab');
const tabObjectsPanel = document.getElementById('tab-objects');
const tabPresetsPanel = document.getElementById('tab-presets');
const floormapObjectsGrid = document.getElementById('floormap-objects-grid');
const floormapObjectsEmpty = document.getElementById('floormap-objects-empty');
const presetsGrid = document.getElementById('presets-grid');
const presetsEmpty = document.getElementById('presets-empty');
const btnSavePreset = document.getElementById('btn-save-preset');
const presetStatusEl = document.getElementById('preset-status');

const pendingFloorplanObjectIds = new Set();
let allPresets = [];
let floormapObjects = [];

sidebarTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.tab;
    sidebarTabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    if (tabObjectsPanel) tabObjectsPanel.style.display = target === 'objects' ? 'block' : 'none';
    if (tabPresetsPanel) tabPresetsPanel.style.display = target === 'presets' ? 'block' : 'none';
  });
});

function buildObjectSvg(item) {
  const size = 28;
  const pad = 3;
  const w = Number(item.width) || 70;
  const h = Number(item.height) || 70;
  const scale = Math.min((size - pad * 2) / w, (size - pad * 2) / h);
  const pw = Math.max(6, w * scale);
  const ph = Math.max(6, h * scale);
  const cx = size / 2;
  const cy = size / 2;

  if (item.shape_type === 'group') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="6" width="11" height="11" fill="#ffffff" stroke="#24222d" stroke-width="1.5"/><circle cx="18" cy="14" r="6" fill="#ffffff" stroke="#24222d" stroke-width="1.5"/></svg>`;
  }

  if (item.shape_type === 'circle') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" xmlns="http://www.w3.org/2000/svg"><ellipse cx="${cx}" cy="${cy}" rx="${(pw / 2).toFixed(1)}" ry="${(ph / 2).toFixed(1)}" fill="#ffffff" stroke="#24222d" stroke-width="1.5"/></svg>`;
  }

  const pts = getRegularPolygonPoints(Number(item.sides) || 4, pw, ph);
  const svgPts = pts.map((p) => `${(cx + p.x).toFixed(1)},${(cy + p.y).toFixed(1)}`).join(' ');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" xmlns="http://www.w3.org/2000/svg"><polygon points="${svgPts}" fill="#ffffff" stroke="#24222d" stroke-width="1.5"/></svg>`;
}

function isObjectInFloorplan(id) {
  return floormapObjects.some((obj) => Number(obj.id) === Number(id));
}

function buildObjectCard(item, { fromPresetsTab }) {
  const alreadyImported = fromPresetsTab && isObjectInFloorplan(item.id);
  const card = document.createElement('div');
  card.className = `palette-card${alreadyImported ? ' is-imported' : ''}`;
  card.draggable = !alreadyImported;
  if (alreadyImported) {
    card.title = 'Already in this floor plan';
  }

  const preview = document.createElement('div');
  preview.className = 'card-preview';
  preview.innerHTML = buildObjectSvg(item);

  const label = document.createElement('span');
  label.className = 'card-name';
  label.textContent = item.name;

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'card-action-btn';
  removeBtn.textContent = '×';
  removeBtn.title = fromPresetsTab ? 'Delete preset' : 'Remove from this floor plan';
  removeBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!fromPresetsTab && !currentFloormapId) {
      pendingFloorplanObjectIds.delete(Number(item.id));
      await refreshObjectLists();
      return;
    }

    const url = fromPresetsTab
      ? `/api/objects/${encodeURIComponent(item.id)}`
      : `/api/objects/${encodeURIComponent(item.id)}?floormapId=${encodeURIComponent(currentFloormapId)}`;
    const res = await fetch(url, { method: 'DELETE' });
    if (res.ok) {
      pendingFloorplanObjectIds.delete(Number(item.id));
      await refreshObjectLists();
    }
  });

  card.appendChild(preview);
  card.appendChild(label);
  card.appendChild(removeBtn);

  if (!alreadyImported) {
    bindPaletteDrag(card, () => ({
      presetId: item.id,
      name: item.name,
      shapeType: item.shape_type,
      width: Number(item.width),
      height: Number(item.height),
      sides: item.sides ? Number(item.sides) : 4,
      ratioLocked: item.ratio_locked !== false,
      rotation: Number(item.rotation) || 0,
      groupData: item.group_data || null,
      fromPresetsTab
    }));
  }

  return card;
}

function renderObjectGrid(gridEl, emptyEl, items, opts) {
  if (!gridEl) return;
  gridEl.innerHTML = '';
  items.forEach((item) => gridEl.appendChild(buildObjectCard(item, opts)));
  if (emptyEl) emptyEl.style.display = items.length === 0 ? 'block' : 'none';
}

async function refreshObjectLists() {
  try {
    const presetsRes = await fetch('/api/objects');
    if (presetsRes.ok) {
      allPresets = await presetsRes.json();
    }

    if (currentFloormapId) {
      const fmRes = await fetch(`/api/objects?floormapId=${encodeURIComponent(currentFloormapId)}`);
      if (fmRes.ok) {
        floormapObjects = await fmRes.json();
      }
    } else {
      floormapObjects = allPresets.filter((item) => pendingFloorplanObjectIds.has(Number(item.id)));
    }

    renderObjectGrid(floormapObjectsGrid, floormapObjectsEmpty, floormapObjects, { fromPresetsTab: false });

    const sortedPresets = [...allPresets].sort((a, b) => {
      const aIn = isObjectInFloorplan(a.id) ? 1 : 0;
      const bIn = isObjectInFloorplan(b.id) ? 1 : 0;
      return aIn - bIn;
    });
    renderObjectGrid(presetsGrid, presetsEmpty, sortedPresets, { fromPresetsTab: true });
  } catch (err) {
    console.error('Failed to load objects/presets:', err);
  }
}

function setPresetStatus(text, stateClass = '') {
  if (!presetStatusEl) return;
  presetStatusEl.textContent = text;
  presetStatusEl.className = `preset-status${stateClass ? ` ${stateClass}` : ''}`;
}

async function saveSelectedAsPreset() {
  const active = canvas.getActiveObject();
  if (!active || active.type === 'activeSelection' || active.type === 'textbox') return;

  const isGroup = active.type === 'group';
  const isPolygon = active.type === 'polygon';
  const payload = {
    name: (propName?.value || active.name || (isGroup ? 'Group' : (isPolygon ? 'Polygon' : 'Circle'))).trim(),
    shape_type: isGroup ? 'group' : (isPolygon ? 'polygon' : 'circle'),
    width: Math.round((isGroup ? active.width : (isPolygon ? active.width : active.rx * 2)) * active.scaleX),
    height: Math.round((isGroup ? active.height : (isPolygon ? active.height : active.ry * 2)) * active.scaleY),
    sides: isPolygon ? (active.sides || 4) : null,
    ratio_locked: active.ratioLocked !== false,
    rotation: Math.round((((active.angle || 0) % 360) + 360) % 360)
  };

  if (isGroup) {
    payload.group_data = active.toObject(SERIALIZED_PROPS);
  }

  if (currentFloormapId) {
    payload.floormap_id = currentFloormapId;
  }

  if (btnSavePreset) btnSavePreset.disabled = true;
  try {
    setPresetStatus('Saving preset...');
    const res = await fetch('/api/objects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      setPresetStatus('Failed to save preset', 'is-error');
      return;
    }

    const created = await res.json();
    if (!currentFloormapId && created?.id) {
      pendingFloorplanObjectIds.add(Number(created.id));
    }

    setPresetStatus('Saved to Presets', 'is-saved');
    await refreshObjectLists();
  } catch (err) {
    console.error('Failed to save preset:', err);
    setPresetStatus('Failed to save preset', 'is-error');
  } finally {
    if (btnSavePreset) btnSavePreset.disabled = false;
  }
}

if (btnSavePreset) {
  btnSavePreset.addEventListener('click', saveSelectedAsPreset);
}