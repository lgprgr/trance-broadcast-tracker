// Calendar years use the visitor's clock. Air dates are already stored in
// broadcast-local YYYY-MM-DD form, so slicing them avoids timezone shifts.
(function (root) {
  const { shows } = root.TranceShows;
  const yearOf = date => date.slice(0, 4);

  // A column takes its place at the first premiere. Keep its successors
  // directly below it, even when other shows debuted between them.
  function timelineOrder() {
    const columns = new Map();
    const ids = Object.keys(shows).sort((a, b) => shows[a].debut.localeCompare(shows[b].debut));
    for (const id of ids) {
      const { column } = shows[id];
      if (!columns.has(column)) columns.set(column, []);
      columns.get(column).push(id);
    }
    return [...columns.values()].flat();
  }

  function archive(series, current) {
    // Keep every switch reachable even when its show file hasn't been loaded.
    const ids = timelineOrder();
    const byYear = new Map();
    for (const { id, years } of series) {
      for (const year of years) {
        if (!byYear.has(year)) byYear.set(year, new Set());
        byYear.get(year).add(id);
      }
    }
    const start = Math.min(+current, ...ids.map(id => +yearOf(shows[id].debut)));
    const end = Math.max(+current + 1, ...byYear.keys());
    const years = Array.from({ length: end - start + 1 }, (_, i) => String(start + i));
    return { years, ids, byYear };
  }

  function selectable(year, enabled) {
    return root.TranceShows.available(year).some(id => enabled[id]);
  }

  function create(onYear) {
    const panel = document.querySelector(".timeline");
    const scroller = panel.querySelector("#timeline-scroll");
    const years = panel.querySelector("#year-options");
    const labels = panel.querySelector("#timeline-labels");
    let selected, restoreFocus;
    let visible = 1;

    function load(series, current) {
      const data = archive(series, current);
      selected = null;
      restoreFocus = years.contains(document.activeElement);
      renderLabels(data.ids);
      years.replaceChildren(...data.years.map(year => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.year = year;
        if (year === current) button.setAttribute("aria-current", "date");
        const aired = data.byYear.get(year);
        const paths = data.ids.map((id, index) => {
          const show = shows[id];
          const first = yearOf(show.debut);
          const last = show.finale && yearOf(show.finale);
          const active = year >= first && (!last || year <= last);
          const successor = shows[data.ids[index + 1]];
          const previous = shows[data.ids[index - 1]];
          const transition = year === last && successor?.column === show.column;
          const handover = transition && yearOf(successor.debut) === last;
          const outgoing = transition && +yearOf(successor.debut) === +last + 1;
          const incoming = year === first && previous?.column === show.column &&
            previous.finale && +yearOf(previous.finale) === +first - 1;
          const classes = ["rail", active && "active", year === first && "start", year === last && "end",
            aired?.has(id) && "aired", year > current && "future", handover && "handover",
            outgoing && "outgoing", incoming && "incoming"].filter(Boolean);
          return `<span aria-hidden="true" class="${classes.join(" ")}" data-show="${id}"></span>`;
        });
        button.innerHTML = `<span class="axis">${year}</span>` + paths.join("");
        return button;
      }));
      panel.hidden = false;
      sizeChart();
    }

    function renderLabels(ids) {
      const range = ids.join("-");
      if (range === labels.dataset.range) return;
      labels.dataset.range = range;
      labels.replaceChildren(...ids.map(id => {
        const show = shows[id];
        const label = document.createElement("label");
        label.className = "logo-toggle";
        label.dataset.show = id;
        label.dataset.tip = root.TranceShows.showLabel(id);
        label.innerHTML = `<input id="show-${id}" type="checkbox" value="${id}">
          <span class="toggle-face"><img class="radio-logo" src="./marks/${show.logo}" alt=""></span>`;
        label.querySelector("input").setAttribute("aria-label", "Include " + show.name);
        return label;
      }));
    }

    function reveal(year) {
      const index = [...years.children].findIndex(button => button.dataset.year === year);
      scroller.scrollLeft = Math.max(0, index - Math.floor(visible / 2)) * scroller.clientWidth / visible;
    }

    function select(year, enabled) {
      const active = Object.keys(shows).filter(id => enabled[id]);
      for (const input of labels.querySelectorAll("input")) {
        input.checked = enabled[input.value];
        input.disabled = active.length === 1 && input.value === active[0];
      }
      for (const rail of years.querySelectorAll(".rail")) {
        rail.classList.toggle("muted", !enabled[rail.dataset.show]);
      }
      for (const button of years.children) {
        button.disabled = !selectable(button.dataset.year, enabled);
        const chosen = button.dataset.year === year;
        button.setAttribute("aria-pressed", String(chosen));
        button.tabIndex = chosen ? 0 : -1;
        if (chosen && restoreFocus) button.focus({ preventScroll: true });
      }
      if (selected !== year) reveal(year);
      selected = year;
      restoreFocus = false;
    }

    years.onclick = event => {
      const button = event.target.closest("[data-year]");
      if (button && !button.disabled) onYear(button.dataset.year);
    };
    years.onkeydown = event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const options = [...years.querySelectorAll("button:enabled")];
      const index = options.indexOf(button);
      const destination = {
        ArrowLeft: options[index - 1],
        ArrowRight: options[index + 1],
        Home: options[0],
        End: options.at(-1),
      }[event.key];
      if (!destination) return;
      reveal(destination.dataset.year);
      destination.focus({ preventScroll: true });
    };

    function sizeChart() {
      const count = years.childElementCount;
      if (!count) return;
      const width = scroller.clientWidth;
      const target = width >= count * 38 ? 38 : 46;
      visible = Math.max(1, Math.min(count, Math.floor(width / target)));
      years.style.setProperty("--visible", visible);
    }
    new ResizeObserver(() => {
      sizeChart();
      if (selected) reveal(selected);
    }).observe(scroller);
    return { load, select };
  }

  root.TranceTimeline = { archive, selectable, create };
})(globalThis);
