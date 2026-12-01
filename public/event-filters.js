const list = document.querySelector(".event-list");

if (list) {
  const filter = document.getElementById("event-filter");
  const sort = document.getElementById("event-sort");
  const emptyMessage = document.getElementById("event-filter-empty");
  const cards = Array.from(list.querySelectorAll(".event-card"));

  function renderEvents() {
    const now = Date.now();
    const sortedCards = [...cards].sort((first, second) => {
      if (sort.value === "date-desc") {
        return Date.parse(second.dataset.startsAt) - Date.parse(first.dataset.startsAt);
      }
      if (sort.value === "name-asc") {
        return first.querySelector(".event-card-title").textContent.localeCompare(
          second.querySelector(".event-card-title").textContent
        );
      }
      if (sort.value === "budget-desc") {
        const firstBudget = first.dataset.budget === "" ? -Infinity : Number(first.dataset.budget);
        const secondBudget = second.dataset.budget === "" ? -Infinity : Number(second.dataset.budget);
        return secondBudget - firstBudget;
      }
      return Date.parse(first.dataset.startsAt) - Date.parse(second.dataset.startsAt);
    });

    let visibleCount = 0;
    for (const card of sortedCards) {
      const startTime = Date.parse(card.dataset.startsAt);
      const isVisible = filter.value === "all" ||
        (filter.value === "upcoming" && startTime >= now) ||
        (filter.value === "past" && startTime < now);
      card.hidden = !isVisible;
      if (isVisible) visibleCount += 1;
      list.append(card);
    }

    emptyMessage.hidden = visibleCount > 0;
  }

  filter.addEventListener("change", renderEvents);
  sort.addEventListener("change", renderEvents);
  renderEvents();
}
