import { showErrors, clearErrors } from "./form-errors.js";

const page = document.getElementById("budget-page");
const eventId = page.dataset.eventId;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: page.dataset.currency || "USD" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

const message = document.getElementById("budget-message");
const summary = document.getElementById("budget-summary");
const layout = document.getElementById("budget-layout");
const scenarioSelect = document.getElementById("scenario-select");
const renameButton = document.getElementById("rename-scenario");
const deleteScenarioButton = document.getElementById("delete-scenario");
const itemForm = document.getElementById("budget-item-form");
const itemErrors = document.getElementById("budget-item-errors");
const saveItemButton = document.getElementById("save-item");
const cancelEditButton = document.getElementById("cancel-item-edit");
const itemsBody = document.getElementById("budget-items-body");
const categoriesHost = document.getElementById("budget-categories");
const timelineHost = document.getElementById("budget-timeline");
const compareHost = document.getElementById("budget-compare");
const scenarioDialog = document.getElementById("scenario-dialog");
const scenarioForm = document.getElementById("scenario-form");
const scenarioErrors = document.getElementById("scenario-errors");
const scenarioCopyField = document.getElementById("scenario-copy-field");
const projectedLabel = document.getElementById("projected-label");
const actualLabel = document.getElementById("actual-label");
const categoryOptions = document.getElementById("budget-category-options");
const attendanceForm = document.getElementById("budget-attendance-form");
const attendanceErrors = document.getElementById("budget-attendance-errors");
const attendanceHost = document.getElementById("budget-attendance");
const people = new Intl.NumberFormat("en-US");

let budget = { event: null, scenarios: [], items: [] };
let currentScenarioId = null;
let editingItemId = null;
let scenarioDialogMode = "create";
let sliderValue = null;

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

function amount(value) {
  return value === null || value === undefined || value === "" ? null : Number(value);
}

function formatDate(dateKey) {
  if (!dateKey) return "—";
  const [year, month, day] = dateKey.slice(0, 10).split("-").map(Number);
  return shortDate.format(new Date(year, month - 1, day));
}

function itemsFor(scenarioId) {
  return budget.items.filter((item) => Number(item.scenario_id) === Number(scenarioId));
}

function scenarioById(scenarioId) {
  return budget.scenarios.find((scenario) => Number(scenario.id) === Number(scenarioId));
}

// Worst and best default to 25% either side of expected when they haven't been set.
function attendanceFor(scenario) {
  const expected = amount(scenario?.expected_attendance) ?? amount(budget.event.expected_attendees);
  const worst = amount(scenario?.worst_attendance) ?? (expected === null ? null : Math.round(expected * 0.75));
  const best = amount(scenario?.best_attendance) ?? (expected === null ? null : Math.round(expected * 1.25));
  return { worst, expected, best };
}

// Per-person items store the price per attendee; everything else is a flat total.
function projectedTotal(item, headcount) {
  const projected = amount(item.projected_amount) || 0;
  return item.per_person ? projected * (headcount || 0) : projected;
}

function totalsFor(items, headcount) {
  const totals = { projectedRevenue: 0, projectedExpenses: 0, actualRevenue: 0, actualExpenses: 0, hasActuals: false };
  for (const item of items) {
    const projected = projectedTotal(item, headcount);
    const actual = amount(item.actual_amount);
    if (item.kind === "revenue") {
      totals.projectedRevenue += projected;
      if (actual !== null) totals.actualRevenue += actual;
    } else {
      totals.projectedExpenses += projected;
      if (actual !== null) totals.actualExpenses += actual;
    }
    if (actual !== null) totals.hasActuals = true;
  }
  totals.projectedNet = totals.projectedRevenue - totals.projectedExpenses;
  totals.actualNet = totals.actualRevenue - totals.actualExpenses;
  return totals;
}

function signedMoney(value) {
  return value > 0 ? `+${money.format(value)}` : money.format(value);
}

function toneClass(value) {
  if (value > 0) return "is-positive";
  if (value < 0) return "is-negative";
  return "";
}

function renderScenarioOptions() {
  scenarioSelect.replaceChildren(...budget.scenarios.map((scenario) => {
    const option = createElement("option", null, scenario.name);
    option.value = scenario.id;
    return option;
  }));
  scenarioSelect.value = String(currentScenarioId);
  deleteScenarioButton.disabled = budget.scenarios.length <= 1;
}

function summaryCard(label, value, detail, tone = "") {
  const card = createElement("div", `budget-card ${tone}`.trim());
  card.append(createElement("span", "budget-card-label", label));
  card.append(createElement("strong", "budget-card-value", value));
  if (detail) card.append(createElement("span", "budget-card-detail", detail));
  return card;
}

function renderSummary(totals, headcount) {
  const cards = [
    summaryCard("Projected revenue", money.format(totals.projectedRevenue),
      totals.hasActuals ? `${money.format(totals.actualRevenue)} actual` : "No actuals yet"),
    summaryCard("Projected expenses", money.format(totals.projectedExpenses),
      totals.hasActuals ? `${money.format(totals.actualExpenses)} actual` : "No actuals yet"),
    summaryCard("Projected net", signedMoney(totals.projectedNet),
      totals.hasActuals ? `${signedMoney(totals.actualNet)} actual` : "Revenue minus expenses", toneClass(totals.projectedNet))
  ];

  const cap = amount(budget.event.budget);
  if (cap !== null) {
    const remaining = cap - totals.projectedExpenses;
    cards.push(summaryCard("Event budget", money.format(cap),
      remaining >= 0 ? `${money.format(remaining)} left after projected expenses` : `${money.format(-remaining)} over budget`,
      remaining >= 0 ? "" : "is-negative"));
  }

  if (headcount !== null) {
    cards.push(summaryCard("Expected attendance", people.format(headcount), "Used for per-person items"));
  }

  summary.replaceChildren(...cards);
}

function renderItems(items, headcount) {
  if (items.length === 0) {
    const row = createElement("tr");
    const cell = createElement("td", "budget-empty", "No line items yet. Add an expense or revenue above.");
    cell.colSpan = 7;
    row.append(cell);
    itemsBody.replaceChildren(row);
    return;
  }

  const sections = [["expense", "Expenses"], ["revenue", "Revenue"]];
  const rows = [];
  for (const [kind, label] of sections) {
    const group = items.filter((item) => item.kind === kind);
    if (group.length === 0) continue;

    const headingRow = createElement("tr", "budget-group-row");
    const headingCell = createElement("th", null, label);
    headingCell.colSpan = 7;
    headingCell.scope = "colgroup";
    headingRow.append(headingCell);
    rows.push(headingRow);

    for (const item of group) rows.push(itemRow(item, headcount));
  }
  itemsBody.replaceChildren(...rows);
}

function itemRow(item, headcount) {
  const projected = projectedTotal(item, headcount);
  const actual = amount(item.actual_amount);
  const row = createElement("tr");
  if (Number(item.id) === editingItemId) row.classList.add("is-editing");

  row.append(createElement("td", null, formatDate(item.item_date)));
  row.append(createElement("td", null, item.category));
  row.append(createElement("td", "budget-description", item.description || "—"));
  const projectedCell = createElement("td", "is-number", money.format(projected));
  if (item.per_person) {
    projectedCell.append(createElement("span", "budget-per-person-detail",
      `${money.format(amount(item.projected_amount) || 0)} × ${people.format(headcount || 0)}`));
  }
  row.append(projectedCell);
  row.append(createElement("td", "is-number", actual === null ? "—" : money.format(actual)));

  // Positive difference is good news: under budget for expenses, over target for revenue.
  const difference = actual === null ? null : (item.kind === "expense" ? projected - actual : actual - projected);
  row.append(createElement("td", `is-number ${difference === null ? "" : toneClass(difference)}`.trim(),
    difference === null ? "—" : signedMoney(difference)));

  const canEdit = budget.event?.can_edit !== false;
  if (canEdit) {
    const actions = createElement("td", "budget-row-actions");
    const edit = createElement("button", "budget-link-button", "Edit");
    edit.type = "button";
    edit.setAttribute("aria-label", `Edit ${item.category} ${item.description || ""}`.trim());
    edit.addEventListener("click", () => startEditing(item));
    const remove = createElement("button", "budget-link-button is-danger", "Delete");
    remove.type = "button";
    remove.setAttribute("aria-label", `Delete ${item.category} ${item.description || ""}`.trim());
    remove.addEventListener("click", () => deleteItem(item, remove));
    actions.append(edit, remove);
    row.append(actions);
  } else {
    row.append(createElement("td", "budget-row-actions", "View only"));
  }
  return row;
}

function renderCategories(items, headcount) {
  if (items.length === 0) {
    categoriesHost.replaceChildren(createElement("p", "panel-empty", "Categories show up once you add items."));
    return;
  }

  const groups = new Map();
  for (const item of items) {
    const key = `${item.kind}:${item.category}`;
    const entry = groups.get(key) || { kind: item.kind, category: item.category, projected: 0, actual: 0, hasActual: false };
    entry.projected += projectedTotal(item, headcount);
    const actual = amount(item.actual_amount);
    if (actual !== null) {
      entry.actual += actual;
      entry.hasActual = true;
    }
    groups.set(key, entry);
  }

  const entries = [...groups.values()].sort((a, b) => a.kind.localeCompare(b.kind) || b.projected - a.projected);
  const largest = Math.max(1, ...entries.map((entry) => Math.max(entry.projected, entry.actual)));
  const list = createElement("ul", "budget-category-list");

  for (const entry of entries) {
    const item = createElement("li", `budget-category is-${entry.kind}`);
    const heading = createElement("div", "budget-category-heading");
    heading.append(createElement("span", null, entry.category));
    heading.append(createElement("span", "budget-category-kind", entry.kind === "revenue" ? "Revenue" : "Expense"));
    item.append(heading);

    for (const [label, value, show] of [["Projected", entry.projected, true], ["Actual", entry.actual, entry.hasActual]]) {
      if (!show) continue;
      const bar = createElement("div", `budget-bar is-${label.toLowerCase()}`);
      const fill = createElement("span", "budget-bar-fill");
      fill.style.width = `${Math.max(2, (value / largest) * 100)}%`;
      bar.append(fill);
      const row = createElement("div", "budget-bar-row");
      row.append(createElement("span", "budget-bar-label", label), bar, createElement("span", "budget-bar-value", money.format(value)));
      item.append(row);
    }
    list.append(item);
  }
  categoriesHost.replaceChildren(list);
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgElement(tag, attributes) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function runningTotals(items, valueOf) {
  const byDate = new Map();
  for (const item of items) {
    const value = valueOf(item);
    if (!item.item_date || value === null) continue;
    const dateKey = item.item_date.slice(0, 10);
    const signed = item.kind === "revenue" ? value : -value;
    byDate.set(dateKey, (byDate.get(dateKey) || 0) + signed);
  }
  let total = 0;
  return [...byDate.keys()].sort().map((dateKey) => {
    total += byDate.get(dateKey);
    return { dateKey, total };
  });
}

function renderTimeline(items, headcount) {
  const projected = runningTotals(items, (item) => projectedTotal(item, headcount));
  const actual = runningTotals(items, (item) => amount(item.actual_amount));
  const undatedCount = items.filter((item) => !item.item_date).length;

  if (projected.length === 0 && actual.length === 0) {
    timelineHost.replaceChildren(createElement("p", "panel-empty", "Add dates to items to see the running total over time."));
    return;
  }

  const width = 320;
  const height = 170;
  const pad = { top: 12, right: 10, bottom: 22, left: 10 };
  const allPoints = [...projected, ...actual];
  const dates = allPoints.map((point) => new Date(`${point.dateKey}T00:00:00`).getTime());
  const minDate = Math.min(...dates);
  const maxDate = Math.max(...dates);
  const values = [0, ...allPoints.map((point) => point.total)];
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const valueRange = maxValue - minValue || 1;

  const x = (dateKey) => {
    if (maxDate === minDate) return width / 2;
    const time = new Date(`${dateKey}T00:00:00`).getTime();
    return pad.left + ((time - minDate) / (maxDate - minDate)) * (width - pad.left - pad.right);
  };
  const y = (value) => pad.top + ((maxValue - value) / valueRange) * (height - pad.top - pad.bottom);

  const svg = svgElement("svg", {
    class: "budget-chart",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": "Running net total over time, projected and actual"
  });
  svg.append(svgElement("line", { class: "budget-chart-zero", x1: pad.left, x2: width - pad.right, y1: y(0), y2: y(0) }));

  for (const [points, className] of [[projected, "is-projected"], [actual, "is-actual"]]) {
    if (points.length === 0) continue;
    // Step line: the total holds steady until the next dated item.
    let path = `M ${x(points[0].dateKey)} ${y(0)} L ${x(points[0].dateKey)} ${y(points[0].total)}`;
    for (let index = 1; index < points.length; index += 1) {
      path += ` L ${x(points[index].dateKey)} ${y(points[index - 1].total)} L ${x(points[index].dateKey)} ${y(points[index].total)}`;
    }
    svg.append(svgElement("path", { class: `budget-chart-line ${className}`, d: path }));
    for (const point of points) {
      const dot = svgElement("circle", { class: `budget-chart-dot ${className}`, cx: x(point.dateKey), cy: y(point.total), r: 3 });
      const title = svgElement("title", {});
      title.textContent = `${formatDate(point.dateKey)}: ${signedMoney(point.total)}`;
      dot.append(title);
      svg.append(dot);
    }
  }

  const firstKey = allPoints.reduce((first, point) => (point.dateKey < first ? point.dateKey : first), allPoints[0].dateKey);
  const lastKey = allPoints.reduce((last, point) => (point.dateKey > last ? point.dateKey : last), allPoints[0].dateKey);
  const startLabel = svgElement("text", { class: "budget-chart-axis", x: pad.left, y: height - 6 });
  startLabel.textContent = formatDate(firstKey);
  svg.append(startLabel);
  if (lastKey !== firstKey) {
    const endLabel = svgElement("text", { class: "budget-chart-axis", x: width - pad.right, y: height - 6, "text-anchor": "end" });
    endLabel.textContent = formatDate(lastKey);
    svg.append(endLabel);
  }

  const legend = createElement("div", "budget-chart-legend");
  legend.append(createElement("span", "is-projected", "Projected net"));
  if (actual.length > 0) legend.append(createElement("span", "is-actual", "Actual net"));

  const parts = [svg, legend];
  if (undatedCount > 0) {
    parts.push(createElement("p", "budget-chart-note", `${undatedCount} item${undatedCount === 1 ? "" : "s"} without a date ${undatedCount === 1 ? "isn't" : "aren't"} shown.`));
  }
  timelineHost.replaceChildren(...parts);
}

function renderCompare() {
  const table = createElement("table", "budget-compare-table");
  const head = createElement("thead");
  const headRow = createElement("tr");
  for (const label of ["Scenario", "Revenue", "Expenses", "Net"]) {
    const cell = createElement("th", label === "Scenario" ? null : "is-number", label);
    cell.scope = "col";
    headRow.append(cell);
  }
  head.append(headRow);

  const body = createElement("tbody");
  for (const scenario of budget.scenarios) {
    const headcount = attendanceFor(scenario).expected;
    const totals = totalsFor(itemsFor(scenario.id), headcount);
    const row = createElement("tr");
    if (Number(scenario.id) === Number(currentScenarioId)) row.classList.add("is-current");
    const nameCell = createElement("td");
    const nameButton = createElement("button", "budget-link-button", scenario.name);
    nameButton.type = "button";
    nameButton.addEventListener("click", () => switchScenario(scenario.id));
    nameCell.append(nameButton);
    if (headcount !== null) nameCell.append(createElement("span", "budget-compare-people", `${people.format(headcount)} people`));
    row.append(nameCell);
    row.append(createElement("td", "is-number", money.format(totals.projectedRevenue)));
    row.append(createElement("td", "is-number", money.format(totals.projectedExpenses)));
    row.append(createElement("td", `is-number ${toneClass(totals.projectedNet)}`.trim(), signedMoney(totals.projectedNet)));
    body.append(row);
  }
  table.append(head, body);

  const parts = [table];
  if (budget.scenarios.length === 1) {
    parts.push(createElement("p", "budget-chart-note", "Create another scenario (for example \"Low turnout\") to compare projections side by side."));
  }
  compareHost.replaceChildren(...parts);
}

function renderCategoryOptions() {
  const defaults = new Set([...categoryOptions.querySelectorAll("option:not([data-custom])")].map((option) => option.value.toLowerCase()));
  const custom = [...new Set(budget.items.map((item) => item.category))]
    .filter((category) => !defaults.has(category.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  categoryOptions.querySelectorAll("option[data-custom]").forEach((option) => option.remove());
  for (const category of custom) {
    const option = createElement("option");
    option.value = category;
    option.dataset.custom = "true";
    categoryOptions.append(option);
  }
}

// Profit is a straight line in attendance: flat amounts plus per-person amounts times headcount.
function profitModel(items) {
  const model = { fixedRevenue: 0, fixedExpenses: 0, perPersonRevenue: 0, perPersonExpenses: 0 };
  for (const item of items) {
    const value = amount(item.projected_amount) || 0;
    const key = `${item.per_person ? "perPerson" : "fixed"}${item.kind === "revenue" ? "Revenue" : "Expenses"}`;
    model[key] += value;
  }
  model.at = (headcount) => {
    const revenue = model.fixedRevenue + model.perPersonRevenue * headcount;
    const expenses = model.fixedExpenses + model.perPersonExpenses * headcount;
    return { revenue, expenses, profit: revenue - expenses };
  };
  return model;
}

function fillAttendanceForm(scenario) {
  if (attendanceForm.contains(document.activeElement)) return;
  for (const field of ["worst_attendance", "expected_attendance", "best_attendance"]) {
    attendanceForm.elements[field].value = amount(scenario?.[field]) ?? "";
  }
  const fallback = attendanceFor(scenario);
  attendanceForm.elements.worst_attendance.placeholder = fallback.worst ?? "";
  attendanceForm.elements.expected_attendance.placeholder = fallback.expected ?? "";
  attendanceForm.elements.best_attendance.placeholder = fallback.best ?? "";
}

function renderAttendance(items, attendance) {
  if (attendance.expected === null) {
    attendanceHost.replaceChildren(createElement("p", "panel-empty",
      "Enter an expected attendance (or set it on the event) to see profit at different turnouts."));
    return;
  }

  const model = profitModel(items);
  const table = createElement("table", "budget-compare-table budget-attendance-table");
  const head = createElement("thead");
  const headRow = createElement("tr");
  for (const label of ["Case", "People", "Revenue", "Expenses", "Profit"]) {
    const cell = createElement("th", label === "Case" ? null : "is-number", label);
    cell.scope = "col";
    headRow.append(cell);
  }
  head.append(headRow);
  const body = createElement("tbody");
  for (const [label, headcount] of [["Worst", attendance.worst], ["Expected", attendance.expected], ["Best", attendance.best]]) {
    const result = model.at(headcount);
    const row = createElement("tr");
    if (label === "Expected") row.classList.add("is-current");
    row.append(createElement("td", null, label));
    row.append(createElement("td", "is-number", people.format(headcount)));
    row.append(createElement("td", "is-number", money.format(result.revenue)));
    row.append(createElement("td", "is-number", money.format(result.expenses)));
    row.append(createElement("td", `is-number ${toneClass(result.profit)}`.trim(), signedMoney(result.profit)));
    body.append(row);
  }
  table.append(head, body);

  const sliderMax = Math.max(10, Math.ceil(Math.max(attendance.best, attendance.expected * 1.5) / 10) * 10);
  if (sliderValue === null || sliderValue > sliderMax) sliderValue = attendance.expected;
  const slider = createElement("input", "budget-attendance-slider");
  slider.type = "range";
  slider.min = "0";
  slider.max = String(sliderMax);
  slider.step = "1";
  slider.value = String(sliderValue);
  slider.setAttribute("aria-label", "Try a different attendance");
  const sliderResult = createElement("p", "budget-attendance-result");
  const showSlider = () => {
    const result = model.at(sliderValue);
    sliderResult.replaceChildren(
      createElement("span", null, `With ${people.format(sliderValue)} people: `),
      createElement("strong", toneClass(result.profit), signedMoney(result.profit))
    );
  };
  slider.addEventListener("input", () => {
    sliderValue = Number(slider.value);
    showSlider();
  });
  showSlider();

  const parts = [table, createElement("p", "budget-attendance-label", "Try a number"), slider, sliderResult];
  const margin = model.perPersonRevenue - model.perPersonExpenses;
  const fixedNet = model.fixedRevenue - model.fixedExpenses;
  let note;
  if (model.perPersonRevenue === 0 && model.perPersonExpenses === 0) {
    note = "Mark items like ticket sales or catering as \"per person\" so profit changes with attendance.";
  } else if (fixedNet >= 0 && margin >= 0) {
    note = "You break even at any attendance.";
  } else if (margin > 0) {
    note = `You break even at ${people.format(Math.ceil(-fixedNet / margin))} people.`;
  } else {
    note = "Each extra guest costs more than they bring in, so more attendance lowers profit.";
  }
  parts.push(createElement("p", "budget-chart-note", note));
  attendanceHost.replaceChildren(...parts);
}

function render() {
  const canEdit = budget.event?.can_edit !== false;
  if (itemForm) itemForm.hidden = !canEdit;
  if (attendanceForm) attendanceForm.hidden = !canEdit;
  if (renameButton) renameButton.hidden = !canEdit;
  if (deleteScenarioButton) deleteScenarioButton.hidden = !canEdit;
  const newScenarioButton = document.getElementById("new-scenario");
  if (newScenarioButton) newScenarioButton.hidden = !canEdit;

  const items = itemsFor(currentScenarioId);
  const scenario = scenarioById(currentScenarioId);
  const attendance = attendanceFor(scenario);
  renderScenarioOptions();
  renderCategoryOptions();
  renderSummary(totalsFor(items, attendance.expected), attendance.expected);
  renderItems(items, attendance.expected);
  renderCategories(items, attendance.expected);
  renderTimeline(items, attendance.expected);
  renderCompare();
  fillAttendanceForm(scenario);
  renderAttendance(items, attendance);
}

function switchScenario(scenarioId) {
  currentScenarioId = Number(scenarioId);
  sliderValue = null;
  clearErrors(attendanceErrors);
  const url = new URL(window.location.href);
  url.searchParams.set("scenario", currentScenarioId);
  window.history.replaceState({}, "", url);
  resetItemForm();
  render();
}

async function loadBudget() {
  budget = await requestJson(`/api/budget/events/${encodeURIComponent(eventId)}`);
  const requested = Number(new URL(window.location.href).searchParams.get("scenario"));
  const ids = budget.scenarios.map((scenario) => Number(scenario.id));
  if (!ids.includes(currentScenarioId)) {
    currentScenarioId = ids.includes(requested) ? requested : ids[0];
  }
  render();
}

function resetItemForm() {
  editingItemId = null;
  itemForm.reset();
  clearErrors(itemErrors);
  saveItemButton.textContent = "Add item";
  cancelEditButton.hidden = true;
  updatePerPersonLabels();
}

function updatePerPersonLabels() {
  const perPerson = itemForm.elements.per_person.checked;
  projectedLabel.textContent = perPerson ? "Per person" : "Projected";
  actualLabel.replaceChildren(perPerson ? "Actual total " : "Actual ", createElement("em", null, "(optional)"));
}

function startEditing(item) {
  editingItemId = Number(item.id);
  clearErrors(itemErrors);
  itemForm.elements.kind.value = item.kind;
  itemForm.elements.category.value = item.category;
  itemForm.elements.description.value = item.description || "";
  itemForm.elements.projected_amount.value = amount(item.projected_amount) ?? "";
  itemForm.elements.actual_amount.value = amount(item.actual_amount) ?? "";
  itemForm.elements.item_date.value = item.item_date ? item.item_date.slice(0, 10) : "";
  itemForm.elements.per_person.checked = Boolean(item.per_person);
  updatePerPersonLabels();
  saveItemButton.textContent = "Save changes";
  cancelEditButton.hidden = false;
  render();
  itemForm.scrollIntoView({ block: "nearest" });
  itemForm.elements.category.focus();
}

async function deleteItem(item, button) {
  const label = item.description ? `${item.category} – ${item.description}` : item.category;
  if (!window.confirm(`Delete “${label}”?`)) return;
  button.disabled = true;
  try {
    await requestJson(`/api/budget/items/${item.id}`, { method: "DELETE" });
    if (editingItemId === Number(item.id)) resetItemForm();
    await loadBudget();
  } catch (error) {
    button.disabled = false;
    showErrors(itemErrors, error.message.split("\n"));
  }
}

itemForm.addEventListener("submit", async (submitEvent) => {
  submitEvent.preventDefault();
  saveItemButton.disabled = true;
  clearErrors(itemErrors);
  const values = Object.fromEntries(new FormData(itemForm));
  values.per_person = itemForm.elements.per_person.checked;
  try {
    if (editingItemId) {
      await requestJson(`/api/budget/items/${editingItemId}`, { method: "PATCH", body: JSON.stringify(values) });
    } else {
      await requestJson(`/api/budget/scenarios/${currentScenarioId}/items`, { method: "POST", body: JSON.stringify(values) });
    }
    resetItemForm();
    await loadBudget();
    itemForm.elements.category.focus();
  } catch (error) {
    showErrors(itemErrors, error.message.split("\n"));
  } finally {
    saveItemButton.disabled = false;
  }
});

itemForm.elements.per_person.addEventListener("change", updatePerPersonLabels);

attendanceForm.addEventListener("submit", async (submitEvent) => {
  submitEvent.preventDefault();
  clearErrors(attendanceErrors);
  const button = document.getElementById("save-attendance");
  button.disabled = true;
  try {
    await requestJson(`/api/budget/scenarios/${currentScenarioId}/attendance`, {
      method: "PATCH",
      body: JSON.stringify(Object.fromEntries(new FormData(attendanceForm)))
    });
    document.activeElement?.blur();
    sliderValue = null;
    await loadBudget();
  } catch (error) {
    showErrors(attendanceErrors, error.message.split("\n"));
  } finally {
    button.disabled = false;
  }
});

cancelEditButton.addEventListener("click", () => {
  resetItemForm();
  render();
});

scenarioSelect.addEventListener("change", () => switchScenario(scenarioSelect.value));

function openScenarioDialog(mode) {
  scenarioDialogMode = mode;
  scenarioForm.reset();
  clearErrors(scenarioErrors);
  const current = budget.scenarios.find((scenario) => Number(scenario.id) === Number(currentScenarioId));
  document.getElementById("scenario-dialog-title").textContent = mode === "rename" ? "Rename scenario" : "New scenario";
  document.getElementById("save-scenario").textContent = mode === "rename" ? "Save" : "Create";
  scenarioCopyField.hidden = mode === "rename";

  if (mode === "rename") {
    scenarioForm.elements.name.value = current?.name || "";
  } else {
    const copySelect = scenarioForm.elements.copy_from_scenario_id;
    const blank = createElement("option", null, "Blank scenario");
    blank.value = "";
    copySelect.replaceChildren(blank, ...budget.scenarios.map((scenario) => {
      const option = createElement("option", null, `Copy of ${scenario.name}`);
      option.value = scenario.id;
      return option;
    }));
    copySelect.value = String(currentScenarioId);
  }
  scenarioDialog.showModal();
  scenarioForm.elements.name.focus();
}

document.getElementById("new-scenario").addEventListener("click", () => openScenarioDialog("create"));
renameButton.addEventListener("click", () => openScenarioDialog("rename"));
document.getElementById("cancel-scenario").addEventListener("click", () => scenarioDialog.close());
scenarioDialog.addEventListener("click", (clickEvent) => {
  if (clickEvent.target === scenarioDialog) scenarioDialog.close();
});

scenarioForm.addEventListener("submit", async (submitEvent) => {
  submitEvent.preventDefault();
  clearErrors(scenarioErrors);
  const values = Object.fromEntries(new FormData(scenarioForm));
  try {
    if (scenarioDialogMode === "rename") {
      await requestJson(`/api/budget/scenarios/${currentScenarioId}`, { method: "PATCH", body: JSON.stringify({ name: values.name }) });
      await loadBudget();
    } else {
      const created = await requestJson(`/api/budget/events/${encodeURIComponent(eventId)}/scenarios`, {
        method: "POST",
        body: JSON.stringify(values)
      });
      await loadBudget();
      switchScenario(created.id);
    }
    scenarioDialog.close();
  } catch (error) {
    showErrors(scenarioErrors, error.message.split("\n"));
  }
});

deleteScenarioButton.addEventListener("click", async () => {
  const current = budget.scenarios.find((scenario) => Number(scenario.id) === Number(currentScenarioId));
  if (!current || !window.confirm(`Delete the “${current.name}” scenario and all of its line items?`)) return;
  deleteScenarioButton.disabled = true;
  try {
    await requestJson(`/api/budget/scenarios/${currentScenarioId}`, { method: "DELETE" });
    currentScenarioId = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("scenario");
    window.history.replaceState({}, "", url);
    await loadBudget();
  } catch (error) {
    window.alert(error.message);
    deleteScenarioButton.disabled = budget.scenarios.length <= 1;
  }
});

loadBudget()
  .then(() => {
    message.hidden = true;
    summary.hidden = false;
    layout.hidden = false;
  })
  .catch(() => {
    message.textContent = "Unable to load this budget. Please refresh the page and try again.";
  });
