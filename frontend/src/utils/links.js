// Links bij apparaten en taken: [{ url, label }]. label is optioneel.

// Voor opslaan: lege regels weg; zonder http(s):// ervoor maken we er https:// van ("youtube.com/…" werkt ook)
export function schoneLinks(links) {
  return links
    .map((l) => ({ url: l.url.trim(), label: l.label?.trim() || null }))
    .filter((l) => l.url)
    .map((l) => ({ ...l, url: /^https?:\/\//i.test(l.url) ? l.url : `https://${l.url}` }))
}

// Voor het formulier: label null → '' (een invoerveld wil een string)
export function linksNaarVelden(links = []) {
  return links.map((l) => ({ url: l.url, label: l.label ?? '' }))
}

// "https://www.youtube.com/watch?v=…" → "youtube.com", als een link geen naam heeft
export function hostnaam(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
