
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

  const dates = [];
  for (let i = 0; i < weekCount * 7; i++) {
    dates.push(new Date(year, month, 1 - leadingDays + i));
  }
  return dates;
}

function createNavButton(label, ariaLabel) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "calendar-nav-button";
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel);
  return button;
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

  container.replaceChildren(header, weekdayRow, grid);

  function changeMonth(offset) {
    const target = new Date(viewYear, viewMonth + offset, 1);
    viewYear = target.getFullYear();
    viewMonth = target.getMonth();
    render();
  }

  function render() {
    const todayKey = toDateKey(new Date());

    title.textContent = new Date(viewYear, viewMonth, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric"
    });

    const dates = getMonthGridDates(viewYear, viewMonth);
    const cells = dates.map((date) => {
      const cell = document.createElement("div");
      cell.className = "calendar-day";
      cell.dataset.date = toDateKey(date);

      if (date.getMonth() !== viewMonth) {
        cell.classList.add("is-outside");
      }

      const dayOfWeek = date.getDay();
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        cell.classList.add("is-weekend");
      }

      if (cell.dataset.date === todayKey) {
        cell.classList.add("is-today");
      }

      const number = document.createElement("span");
      number.className = "calendar-day-number";
      number.textContent = date.getDate();
      cell.append(number);

      const dayEvents = events.filter((event) => {
        const startsKey = toDateKey(event.startsAt);
        const endsKey = event.endsAt && toDateKey(event.endsAt) > startsKey
          ? toDateKey(event.endsAt)
          : startsKey;
        return cell.dataset.date >= startsKey && cell.dataset.date <= endsKey;
      }).sort((first, second) => first.startsAt - second.startsAt || first.name.localeCompare(second.name));

      if (dayEvents.length) {
        cell.classList.add(dayEvents.length === 1 ? "has-one-event" : "has-multiple-events");
        const eventArea = document.createElement("div");
        eventArea.className = "calendar-events";
        function addEvent(event, compact) {
          const eventButton = document.createElement("button");
          eventButton.type = "button";
          eventButton.className = `calendar-event${compact ? " is-compact" : ""}`;
          eventButton.dataset.eventId = event.id;
          eventButton.style.setProperty("--event-color", event.color);
          eventButton.setAttribute("aria-label", `Open ${event.name}, ${describeEventDay(event, cell.dataset.date)}`);
          eventButton.title = event.name;

          const eventName = document.createElement("span");
          eventName.className = "calendar-event-title";
          eventName.textContent = event.name;
          eventButton.append(eventName);

          const time = document.createElement("span");
          time.className = "calendar-event-time";
          time.textContent = describeEventDay(event, cell.dataset.date);
          eventButton.append(time);

          if (!compact && event.location) {
            const location = document.createElement("span");
            location.className = "calendar-event-location";
            location.textContent = event.location;
            eventButton.append(location);
          }
          eventArea.append(eventButton);
        }

        function renderEventItems(expanded = false) {
          eventArea.replaceChildren();
          const visibleEvents = expanded ? dayEvents : dayEvents.slice(0, 2);
          for (const event of visibleEvents) addEvent(event, dayEvents.length > 1);
          if (!expanded && dayEvents.length > 2) {
            const more = document.createElement("button");
            more.type = "button";
            more.className = "calendar-events-more";
            more.textContent = `+${dayEvents.length - 2} more`;
            more.setAttribute("aria-label", `Show ${dayEvents.length - 2} more events on ${cell.dataset.date}`);
            more.addEventListener("click", () => renderEventItems(true));
            eventArea.append(more);
          } else if (expanded && dayEvents.length > 2) {
            const less = document.createElement("button");
            less.type = "button";
            less.className = "calendar-events-more";
            less.textContent = "Show less";
            less.addEventListener("click", () => renderEventItems(false));
            eventArea.append(less);
          }
        }

        renderEventItems(false);
        cell.append(eventArea);
      }

      return cell;
    });

    grid.replaceChildren(...cells);
  }

  render();
}

function describeEventDay(event, dateKey) {
  const startKey = toDateKey(event.startsAt);
  const endKey = event.endsAt ? toDateKey(event.endsAt) : startKey;
  if (dateKey > startKey && dateKey < endKey) return "Continues";
  if (dateKey === endKey && dateKey > startKey) {
    return `Ends ${event.endsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  }
  const startTime = event.startsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (event.endsAt && startKey === endKey) {
    const endTime = event.endsAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return `${startTime}–${endTime}`;
  }
  return `Starts ${startTime}`;
}
