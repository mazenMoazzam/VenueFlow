const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMonthGridDates(year, month) {
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingDays = (firstOfMonth.getDay() + 6) % 7;
  const weekCount = Math.ceil((leadingDays + daysInMonth) / 7);

  return Array.from(
    { length: weekCount * 7 },
    (_, index) => new Date(year, month, 1 - leadingDays + index)
  );
}

function createNavButton(label, ariaLabel) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "calendar-nav-button";
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel);
  return button;
}

function eventDateRange(event) {
  const start = toDateKey(event.startsAt);
  const end = event.endsAt ? toDateKey(event.endsAt) : start;
  return { start, end: end >= start ? end : start };
}

function formatEventRange(event, startKey, endKey) {
  if (startKey === endKey) {
    return event.startsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }

  const startDate = new Date(`${startKey}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const endDate = new Date(`${endKey}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const startTime = event.startsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${startDate}–${endDate} · ${startTime}`;
}

export function createCalendar(container) {
  const today = new Date();
  let viewYear = today.getFullYear();
  let viewMonth = today.getMonth();

  const title = document.createElement("h2");
  title.className = "calendar-title";

  const header = document.createElement("div");
  header.className = "calendar-header";
  const prevButton = createNavButton("‹", "Previous month");
  const nextButton = createNavButton("›", "Next month");
  const todayButton = createNavButton("Today", "Go to today");
  todayButton.classList.add("calendar-today-button");

  prevButton.addEventListener("click", () => changeMonth(-1));
  nextButton.addEventListener("click", () => changeMonth(1));
  todayButton.addEventListener("click", () => {
    const now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    render();
  });
  header.append(title, prevButton, nextButton, todayButton);

  const weekdayRow = document.createElement("div");
  weekdayRow.className = "calendar-weekdays";
  for (const name of WEEKDAYS) {
    const cell = document.createElement("div");
    cell.className = "calendar-weekday";
    cell.textContent = name;
    weekdayRow.append(cell);
  }

  const grid = document.createElement("div");
  grid.className = "calendar-grid";
  const events = Array.from(document.querySelectorAll(".event-list .event-card[data-event-id]"), (card) => ({
    id: card.dataset.eventId,
    name: card.querySelector(".event-card-title")?.textContent.trim() || "Untitled event",
    startsAt: new Date(card.dataset.startsAt),
    endsAt: card.dataset.endsAt ? new Date(card.dataset.endsAt) : null,
    location: card.querySelector(".event-card-location")?.textContent.trim() || "",
    color: getComputedStyle(card).getPropertyValue("--event-color").trim() || "var(--color-accent)"
  })).filter((event) => !Number.isNaN(event.startsAt.getTime()));
  const eventColors = new Map(events.map((event) => [String(event.id), event.color]));
  let tasks = [];

  document.addEventListener("venueflow:tasks-changed", (changeEvent) => {
    tasks = (changeEvent.detail || []).filter((task) => task.due_date);
    render();
  });

  container.replaceChildren(header, weekdayRow, grid);

  function changeMonth(offset) {
    const target = new Date(viewYear, viewMonth + offset, 1);
    viewYear = target.getFullYear();
    viewMonth = target.getMonth();
    render();
  }

  function createTaskChip({ task, startColumn, lane }, weekDates) {
    const isDone = Boolean(task.completed_at);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "calendar-event calendar-week-event calendar-task";
    if (isDone) chip.classList.add("is-complete");
    if (weekDates[startColumn].getMonth() !== viewMonth) chip.classList.add("is-outside-month");
    chip.dataset.eventId = task.event_id;
    chip.style.setProperty("--event-color", eventColors.get(String(task.event_id)) || "var(--color-accent)");
    chip.style.gridColumn = `${startColumn + 1} / ${startColumn + 2}`;
    chip.style.gridRow = String(lane + 1);
    const status = isDone ? "done" : "due";
    chip.title = `Task ${status}: ${task.title} · ${task.event_name}`;
    chip.setAttribute("aria-label", `Task ${status}: ${task.title}, for ${task.event_name}. Open event.`);

    const mark = document.createElement("span");
    mark.className = "calendar-task-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = isDone ? "✓" : "○";

    const title = document.createElement("span");
    title.className = "calendar-event-title";
    title.textContent = task.title;

    chip.append(mark, title);
    return chip;
  }

  function render() {
    const todayKey = toDateKey(new Date());
    title.textContent = new Date(viewYear, viewMonth, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric"
    });

    const dates = getMonthGridDates(viewYear, viewMonth);
    const weeks = [];

    for (let weekIndex = 0; weekIndex < dates.length / 7; weekIndex += 1) {
      const weekDates = dates.slice(weekIndex * 7, weekIndex * 7 + 7);
      const weekStart = toDateKey(weekDates[0]);
      const weekEnd = toDateKey(weekDates[6]);
      const week = document.createElement("div");
      week.className = "calendar-week";

      for (const date of weekDates) {
        const cell = document.createElement("div");
        const dateKey = toDateKey(date);
        cell.className = "calendar-day";
        cell.dataset.date = dateKey;
        if (date.getMonth() !== viewMonth) cell.classList.add("is-outside");
        if (date.getDay() === 0 || date.getDay() === 6) cell.classList.add("is-weekend");
        if (dateKey === todayKey) cell.classList.add("is-today");

        const number = document.createElement("span");
        number.className = "calendar-day-number";
        number.textContent = date.getDate();
        cell.append(number);
        week.append(cell);
      }

      const weekEvents = events
        .map((event) => {
          const range = eventDateRange(event);
          if (range.end < weekStart || range.start > weekEnd) return null;
          const startColumn = Math.max(0, weekDates.findIndex((date) => toDateKey(date) >= range.start));
          const afterEndColumn = weekDates.findIndex((date) => toDateKey(date) > range.end);
          const endColumn = afterEndColumn === -1 ? 6 : Math.min(6, afterEndColumn - 1);
          return { kind: "event", event, range, startColumn, endColumn };
        })
        .filter(Boolean)
        .sort((a, b) => a.startColumn - b.startColumn || a.endColumn - b.endColumn || a.event.startsAt - b.event.startsAt);

      const weekTasks = tasks
        .filter((task) => task.due_date >= weekStart && task.due_date <= weekEnd)
        .map((task) => {
          const column = weekDates.findIndex((date) => toDateKey(date) === task.due_date);
          return { kind: "task", task, startColumn: column, endColumn: column };
        })
        .sort((a, b) => a.startColumn - b.startColumn || Boolean(a.task.completed_at) - Boolean(b.task.completed_at));
      weekEvents.push(...weekTasks);

      // Greedy interval partitioning gives overlapping events separate rows.
      const laneEndColumns = [];
      for (const item of weekEvents) {
        let lane = laneEndColumns.findIndex((lastEndColumn) => lastEndColumn < item.startColumn);
        if (lane === -1) lane = laneEndColumns.length;
        laneEndColumns[lane] = item.endColumn;
        item.lane = lane;
      }

      const laneCount = laneEndColumns.length;
      const laneHeights = Array(laneCount).fill(28);
      for (const item of weekEvents) {
        item.isDetailed = item.kind === "event" && !weekEvents.some((other) => other !== item
          && item.startColumn <= other.endColumn
          && other.startColumn <= item.endColumn);
        if (item.isDetailed) laneHeights[item.lane] = 60;
      }
      const lanesHeight = laneHeights.reduce((total, height) => total + height, 0) + Math.max(0, laneCount - 1) * 4;
      week.style.minHeight = `${Math.max(112, 44 + lanesHeight)}px`;

      if (weekEvents.length) {
        const eventLayer = document.createElement("div");
        eventLayer.className = "calendar-week-events";
        eventLayer.setAttribute("role", "group");
        eventLayer.setAttribute("aria-label", `Events for week of ${weekStart}`);
        eventLayer.style.gridTemplateRows = laneHeights.map((height) => `${height}px`).join(" ");

        for (const item of weekEvents) {
          if (item.kind === "task") {
            eventLayer.append(createTaskChip(item, weekDates));
            continue;
          }
          const { event, range, startColumn, endColumn, lane, isDetailed } = item;
          const eventButton = document.createElement("button");
          eventButton.type = "button";
          eventButton.className = "calendar-event calendar-week-event";
          if (isDetailed) eventButton.classList.add("is-detailed");
          if (weekDates.slice(startColumn, endColumn + 1).every((date) => date.getMonth() !== viewMonth)) {
            eventButton.classList.add("is-outside-month");
          }
          eventButton.dataset.eventId = event.id;
          eventButton.style.setProperty("--event-color", event.color);
          eventButton.style.gridColumn = `${startColumn + 1} / ${endColumn + 2}`;
          eventButton.style.gridRow = String(lane + 1);
          eventButton.setAttribute("aria-label", `Open ${event.name}, ${formatEventRange(event, range.start, range.end)}`);
          eventButton.title = `${event.name} · ${formatEventRange(event, range.start, range.end)}`;

          const eventName = document.createElement("span");
          eventName.className = "calendar-event-title";
          eventName.textContent = event.name;
          eventButton.append(eventName);

          const eventTime = document.createElement("span");
          eventTime.className = "calendar-event-time";
          eventTime.textContent = formatEventRange(event, range.start, range.end);
          eventButton.append(eventTime);

          if (isDetailed && event.location) {
            const eventLocation = document.createElement("span");
            eventLocation.className = "calendar-event-location";
            eventLocation.textContent = event.location;
            eventButton.append(eventLocation);
          }
          eventLayer.append(eventButton);
        }

        week.append(eventLayer);
      }
      weeks.push(week);
    }

    grid.replaceChildren(...weeks);
  }

  render();
}
