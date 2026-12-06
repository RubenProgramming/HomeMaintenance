// Het startscherm (staat in index.html) weghalen zodra de eerste pagina compleet is.
//
// Hoe weten we dat? useApi meldt elk verzoek dat bij het opstarten begint (startVerzoek) en
// meldt het af als het klaar is (verzoekKlaar). Zijn ze allemaal binnen, dan vervaagt het
// startscherm in één keer naar de complete pagina: geen laadblokken, geen tegels die
// één voor één binnenkomen. Een pagina zonder verzoeken: AppShell roept startKlaarAlsLeeg().

const MIN_TONEN = 450 // ms vanaf het openen: korter voelt als een flits
const MAX_WACHTEN = 1000 // ms extra wachten op de lettertypen, daarna niet langer

let open = 0
let weg = false

export function startVerzoek() {
  if (!weg) open++
}

export function verzoekKlaar() {
  if (weg) return
  open = Math.max(0, open - 1)
  if (open === 0) verberg()
}

export function startKlaarAlsLeeg() {
  if (!weg && open === 0) verberg()
}

function verberg() {
  if (weg) return
  weg = true
  const scherm = document.getElementById('start')
  if (!scherm) {
    document.documentElement.classList.add('rustig')
    return
  }
  // Wachten op de lettertypen (anders verspringt de tekst net na het verdwijnen),
  // maar nooit langer dan MAX_WACHTEN
  const letters = Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, MAX_WACHTEN))])
  const minimaal = new Promise((r) => setTimeout(r, Math.max(0, MIN_TONEN - performance.now())))
  Promise.all([letters, minimaal]).then(() => {
    // Eén frame wachten, zodat React de pagina zeker getekend heeft
    requestAnimationFrame(() => {
      document.documentElement.classList.add('rustig')
      scherm.classList.add('start--weg')
      scherm.setAttribute('aria-busy', 'false')
      setTimeout(() => scherm.remove(), 400)
    })
  })
}

// Veiligheidsnet: wat er ook misgaat, na 25 seconden mag je de app zien (met een foutmelding)
setTimeout(() => {
  open = 0
  verberg()
}, 25000)
