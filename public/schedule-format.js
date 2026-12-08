// Shared by the schedule page, the event page and the public RSVP page.
// Times are formatted in the browser so they show in the viewer's timezone, not the server's.

export const AUDIENCE_LABELS = {
  everyone: "Everyone",
  attendees: "Attendees",
  staff: "Staff only"
};

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const shortDateTimeFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

export function localDayKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function dayLabel(value) {
  return dayFormat.format(new Date(value));
}

export function formatTimeRange(startsAt, endsAt) {
  const start = timeFormat.format(new Date(startsAt));
  if (!endsAt) return start;
  const end = localDayKey(endsAt) === localDayKey(startsAt)
    ? timeFormat.format(new Date(endsAt))
    : shortDateTimeFormat.format(new Date(endsAt));
  return `${start} – ${end}`;
}

// Fills in times and adds a heading before the first item of each day.
export function enhanceScheduleList(list) {
  let previousDay = null;
  for (const entry of [...list.querySelectorAll(".schedule-entry[data-starts-at]")]) {
    const { startsAt, endsAt } = entry.dataset;
    const time = entry.querySelector(".schedule-time");
    if (time) time.textContent = formatTimeRange(startsAt, endsAt || null);

    const day = localDayKey(startsAt);
    if (day !== previousDay) {
      const heading = document.createElement("li");
      heading.className = "schedule-day-heading";
      heading.textContent = dayLabel(startsAt);
      entry.before(heading);
      previousDay = day;
    }
  }
}
