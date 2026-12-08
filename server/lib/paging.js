// Split a reply into watch-sized pages, preferring paragraph, then sentence,
// then word boundaries.
export function paginate(text, size) {
  const pages = [];
  let rest = text.trim();
  while (rest.length > size) {
    const window = rest.slice(0, size);
    let cut = window.lastIndexOf("\n\n");
    if (cut < size * 0.5) cut = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! ")) + 1;
    if (cut < size * 0.5) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = size;
    pages.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest.length || pages.length === 0) pages.push(rest);
  return pages;
}

// Watch fonts cover a limited character set; replace common typography
// and strip Markdown so the text renders cleanly.
export function watchFriendly(text) {
  return text
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)\*(\S.*?)\*(?=\s|$)/g, "$1$2")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "- ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
