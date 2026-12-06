// Uitleg van een taak als losse stappen: één stap per regel.
// "1. ", "2) ", "- " of "• " aan het begin van een regel laten we weg (de app nummert zelf).
export function naarStappen(tekst) {
  return (tekst ?? '')
    .split('\n')
    .map((regel) => regel.replace(/^\s*(\d+[.)]|[-*•])\s+/, '').trim())
    .filter(Boolean)
}
