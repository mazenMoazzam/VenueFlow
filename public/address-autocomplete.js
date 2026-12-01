const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 300;

function attachAddressAutocomplete(input, index) {
  const list = document.createElement("ul");
  list.className = "address-suggestions";
  list.id = `address-suggestions-${index}`;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  input.after(list);
  input.parentElement.classList.add("address-field");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");
  input.autocomplete = "off";

  let suggestions = [];
  let activeIndex = -1;
  let debounceTimer = null;
  let pendingRequest = null;

  function close() {
    list.hidden = true;
    list.replaceChildren();
    suggestions = [];
    activeIndex = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function highlight(nextIndex) {
    activeIndex = nextIndex;
    [...list.children].forEach((item, itemIndex) => {
      item.setAttribute("aria-selected", String(itemIndex === activeIndex));
    });
    if (activeIndex >= 0) {
      input.setAttribute("aria-activedescendant", list.children[activeIndex].id);
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function choose(address) {
    input.value = address;
    close();
  }

  function render(addresses) {
    suggestions = addresses;
    activeIndex = -1;
    list.replaceChildren(
      ...addresses.map((address, addressIndex) => {
        const item = document.createElement("li");
        item.id = `${list.id}-${addressIndex}`;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", "false");
        item.textContent = address;
        item.addEventListener("mousedown", (event) => {
          event.preventDefault();
          choose(address);
        });
        return item;
      })
    );
    list.hidden = addresses.length === 0;
    input.setAttribute("aria-expanded", String(addresses.length > 0));
  }

  async function search(text) {
    pendingRequest?.abort();
    pendingRequest = new AbortController();
    try {
      const response = await fetch(`/api/places/autocomplete?text=${encodeURIComponent(text)}`, {
        signal: pendingRequest.signal
      });
      if (!response.ok) return close();
      render(await response.json());
    } catch (error) {
      if (error.name !== "AbortError") close();
    }
  }

  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    const text = input.value.trim();
    if (text.length < MIN_QUERY_LENGTH) {
      pendingRequest?.abort();
      return close();
    }
    debounceTimer = setTimeout(() => search(text), DEBOUNCE_MS);
  });

  input.addEventListener("keydown", (event) => {
    if (list.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      highlight((activeIndex + step + suggestions.length) % suggestions.length);
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      choose(suggestions[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });

  input.addEventListener("blur", () => {
    clearTimeout(debounceTimer);
    pendingRequest?.abort();
    close();
  });
}

document.querySelectorAll("input[data-address-autocomplete]").forEach(attachAddressAutocomplete);
