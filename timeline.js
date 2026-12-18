// Calendar years use the visitor's clock. Air dates are already stored in
// broadcast-local YYYY-MM-DD form, so slicing them avoids timezone shifts.
(function (root) {
  const { shows } = root.TranceShows;
  const yearOf = date => date.slice(0, 4);

  function archive(episodes, current) {
    const byYear = new Map();
    for (const entry of episodes) {
      const year = yearOf(entry.date);
      if (!byYear.has(year)) byYear.set(year, {});
      (byYear.get(year)[entry.show] ??= []).push(entry);
    }
    const ids = Object.keys(shows).filter(id => episodes.some(e => e.show === id));
    const start = Math.min(+current, ...ids.map(id => +yearOf(shows[id].debut)));
    const end = Math.max(+current + 1, ...byYear.keys());
    const years = Array.from({ length: end - start + 1 }, (_, i) => String(start + i));
    return { years, ids, byYear };
  }

  function create(onYear, onEpisode) {
    const panel = document.querySelector(".timeline");
    const get = id => panel.querySelector("#" + id);
    const scroller = get("timeline-scroll");
    const years = get("year-options");
    const details = get("episode-options");
    const caption = get("timeline-caption");
    const labels = get("timeline-labels");
    const prev = get("year-prev");
    const next = get("year-next");
    let data, current, selected, overview, restoreFocus;
    let visible = 1;

    function load(episodes, today) {
      current = today;
      data = archive(episodes, current);
      restoreFocus = panel.contains(document.activeElement) && document.activeElement.dataset.year;
      years.replaceChildren(...data.years.map(year => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.year = year;
        if (year === current) button.setAttribute("aria-current", "date");
        const counts = [];
        const paths = data.ids.map((id, index) => {
          const show = shows[id];
          const first = yearOf(show.debut);
          const last = show.finale && yearOf(show.finale);
          const active = year >= first && (!last || year <= last);
          const count = data.byYear.get(year)?.[id]?.length ?? 0;
          if (count) counts.push(id.toUpperCase() + " " + count);
          const successor = shows[data.ids[index + 1]];
          const handover = year === last && successor?.column === show.column && successor.debut === show.finale;
          const classes = ["rail", active && "active", year === first && "start", year === last && "end",
            count && "aired", year > current && "future", handover && "handover"].filter(Boolean);
          return `<span aria-hidden="true" class="${classes.join(" ")}" data-show="${id}"></span>`;
        });
        button.title = year + " · " + (counts.join(" · ") || "No archived episodes");
        button.setAttribute("aria-label", button.title);
        button.innerHTML = `<span class="axis">${year}</span>` + paths.join("");
        return button;
      }));
      panel.hidden = false;
      sizeChart();
    }

    function renderLabels(ids) {
      const range = ids.join("-") + (details.hidden ? "-years" : "-episodes");
      if (range === labels.dataset.range) return;
      labels.dataset.range = range;
      labels.innerHTML = ids.map(id => {
        const show = shows[id];
        const start = yearOf(show.debut);
        const period = start + "–" + (show.finale ? yearOf(show.finale).slice(2) : "");
        return `<button type="button" data-show="${id}" data-debut="${start}"
          title="${show.name} · Go to ${start}" aria-label="Jump to ${show.name} in ${start}">
          <img class="radio-logo" src="./marks/${show.logo}" alt="">
          <span>${id.toUpperCase()}<small>${period}</small></span></button>`;
      }).join("");
    }

    labels.onclick = event => {
      const button = event.target.closest("[data-debut]");
      if (!button) return;
      details.hidden = true;
      if (button.dataset.debut === selected) select(selected);
      else onYear(button.dataset.debut);
    };

    // Give each month its own set of targets. This keeps specials separate
    // even when two programmes aired on the same day.
    function renderEpisodes(annual) {
      const ids = data.ids.filter(id => annual[id]);
      renderLabels(ids);
      const monthName = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
      const months = Array.from({ length: 12 }, (_, i) => {
        const cell = document.createElement("div");
        const month = selected + "-" + String(i + 1).padStart(2, "0");
        const title = monthName.format(new Date(month + "-01"));
        cell.innerHTML = `<span class="axis">${title}</span>`;
        for (const id of ids) {
          const lane = document.createElement("div");
          lane.dataset.show = id;
          const entries = annual[id].filter(e => e.date.startsWith(month))
            .sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
          for (const entry of entries) {
            const button = document.createElement("button");
            button.type = "button";
            const number = entry.number ?? entry.specialNumber ?? entry.title ?? "Special";
            button.title = `${id.toUpperCase()} ${number} · ${title} ${Number(entry.date.slice(-2))}, ${selected}`;
            button.setAttribute("aria-label", button.title);
            button.onclick = () => onEpisode(entry);
            lane.append(button);
          }
          cell.append(lane);
        }
        return cell;
      });
      details.replaceChildren(...months);
      const points = details.querySelectorAll("button");
      points.forEach((button, i) => { button.tabIndex = i ? -1 : 0; });
    }

    function reveal(button) {
      const index = data.years.indexOf(button.dataset.year);
      scroller.scrollLeft = Math.max(0, index - Math.floor(visible / 2)) * scroller.clientWidth / visible;
    }

    function select(year) {
      const changed = selected !== year;
      selected = year;
      const annual = data.byYear.get(year);
      const total = Object.values(annual ?? {}).reduce((n, list) => n + list.length, 0);
      const index = data.years.indexOf(year);
      get("year-current").textContent = year;
      get("year-today").textContent = selected === current ? "Now" : current;
      get("year-today").setAttribute("aria-label", "Jump to current year, " + current);
      prev.disabled = index === 0;
      next.disabled = index === data.years.length - 1;
      get("view-episodes").disabled = !total;
      if (!total) details.hidden = true;
      years.hidden = !details.hidden;
      get("view-years").setAttribute("aria-pressed", String(!years.hidden));
      get("view-episodes").setAttribute("aria-pressed", String(!details.hidden));
      overview = total ? `${total} archived episodes in ${year}` : "No archived episodes in " + year;
      caption.textContent = overview;
      for (const button of years.children) {
        const chosen = button.dataset.year === year;
        button.setAttribute("aria-pressed", String(chosen));
        button.tabIndex = chosen ? 0 : -1;
      }
      if (details.hidden) {
        renderLabels(data.ids);
        sizeChart();
        const button = years.children[index];
        reveal(button);
        if (restoreFocus) button.focus({ preventScroll: true });
      } else {
        renderEpisodes(annual);
        if (changed) scroller.scrollLeft = selected === current ? scroller.scrollWidth : 0;
      }
      restoreFocus = false;
    }

    get("view-years").onclick = () => {
      details.hidden = true;
      select(selected);
    };
    get("view-episodes").onclick = () => {
      if (!details.hidden) return;
      details.hidden = false;
      select(selected);
      scroller.scrollLeft = selected === current ? scroller.scrollWidth : 0;
    };
    get("year-today").onclick = () => {
      details.hidden = true;
      if (selected === current) select(current);
      else onYear(current);
    };
    function step(delta) {
      const year = data.years[data.years.indexOf(selected) + delta];
      if (year) onYear(year);
    }
    prev.onclick = () => step(-1);
    next.onclick = () => step(1);
    years.onclick = event => {
      const button = event.target.closest("[data-year]");
      if (button) onYear(button.dataset.year);
    };
    scroller.onkeydown = event => {
      const button = event.target.closest("button");
      if (!button) return;
      const items = [...(details.hidden ? years : details).querySelectorAll("button")];
      const index = items.indexOf(button);
      const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: items.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const destination = items[target];
      if (!destination) return;
      if (details.hidden) reveal(destination);
      else {
        button.tabIndex = -1;
        destination.tabIndex = 0;
        destination.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      }
      destination.focus({ preventScroll: true });
    };
    function preview(event) {
      caption.textContent = event.target.closest("button")?.title || overview;
    }
    scroller.onpointerover = scroller.onfocusin = preview;
    scroller.onpointerleave = scroller.onfocusout = () => { caption.textContent = overview; };
    function sizeChart() {
      if (!data || !details.hidden) return;
      const width = scroller.clientWidth;
      const target = width >= data.years.length * 38 ? 38 : 46;
      visible = Math.max(1, Math.min(data.years.length, Math.floor(width / target)));
      years.style.setProperty("--visible", visible);
    }
    new ResizeObserver(() => {
      sizeChart();
      if (selected && details.hidden) reveal(years.children[data.years.indexOf(selected)]);
    }).observe(scroller);
    return { load, select };
  }

  root.TranceTimeline = { archive, create };
})(globalThis);
