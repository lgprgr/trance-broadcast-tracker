// Full lists for collection tests. Parser tests also exercise single rows.
export function article(number, count = 12) {
  const items = Array.from({ length: count }, (_, i) => `<li>Artist – Song ${i + 1}</li>`);
  return `<title>ASOT ${number}</title><main><ol class="wp-block-list">${items.join("")}</ol></main>`;
}

export const chapters = Array.from({ length: 20 }, (_, i) =>
  `${String(Math.floor(i / 10)).padStart(2, "0")}:${String(i % 10 * 6).padStart(2, "0")}:30 Artist - Song ${i + 1}`
).join("\n");
