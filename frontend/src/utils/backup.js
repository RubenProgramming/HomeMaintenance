// De back-up die je downloadt bij Instellingen: één zip met alles (backend/kern/backup.py).

// Een zip eindigt met een inhoudsopgave die begint met "PK 5 6". Ontbreekt die, dan is de download
// onderweg afgebroken. De browser merkt dat niet altijd zelf.
export async function isHeleZip(blob) {
  if (blob.size < 22) return false
  const eind = new Uint8Array(await blob.slice(-22).arrayBuffer())
  return eind[0] === 0x50 && eind[1] === 0x4b && eind[2] === 5 && eind[3] === 6
}

// mijn-huis-2026-12-23.zip
export const backupNaam = (dag) => `mijn-huis-${dag}.zip`

// 1234567 -> "1,2 MB"
export function grootte(bytes) {
  const mb = bytes / 1_000_000
  if (mb < 0.1) return 'minder dan 0,1 MB'
  return `${mb.toLocaleString('nl-NL', { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`
}
