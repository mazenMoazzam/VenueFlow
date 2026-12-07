import { dueDateText, isOverdue } from "./tasks.js";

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
