import { useEffect, useState } from 'react'
import { ArrowPathIcon, BookOpenIcon, CheckIcon, SparklesIcon } from '@heroicons/react/20/solid'
import { createTask, getHandleidingVoorstellen, updateAsset } from './api'
import { eersteKeer, interval, vandaagInput, vanInputDatum } from '../../utils/datum'
import Sheet from '../../ui/Sheet'
import LaatstGedaan from './LaatstGedaan'
import '../../ui/Formulier.css'
import './OnderhoudKiezer.css'
import './HandleidingKaart.css'

const GEGEVENS = [
  ['brand', 'Merk'],
  ['model', 'Model'],
]

// Wat Claude uit de handleiding haalt: onderhoudstaken (met stappen en paginanummer),
// en merk, model en specificaties. Niets gaat vanzelf de app in: je vinkt aan wat je wilt.
// - Taken die je al hebt (zelfde titel) staan uit.
// - Gegevens die je al hebt staan uit als ze anders zijn, en worden niet getoond als ze gelijk zijn.
// Props: apparaat, taken (van dit apparaat), onLees(pagina), onOpgeslagen(), onSluit
function HandleidingVoorstellenSheet({ apparaat, taken, onLees, onOpgeslagen, onSluit }) {
  const handleiding = apparaat.manual
  const [antwoord, setAntwoord] = useState(null)
  const [poging, setPoging] = useState({ nummer: 0, opnieuw: false })
  const [laadFout, setLaadFout] = useState(null)
  const [gekozen, setGekozen] = useState(new Set()) // sleutels: 'taak:3', 'brand', 'model', 'spec:Vermogen'
  const [laatst, setLaatst] = useState({ soort: 'onbekend', datum: vandaagInput() })
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  const bestaandeTitels = new Set(taken.map((t) => t.title.trim().toLowerCase()))
  const heeftAl = (t) => bestaandeTitels.has(t.title.trim().toLowerCase())

  useEffect(() => {
    let weg = false
    // Eerder gelezen? Dan staan de voorstellen al bij de handleiding (kost niets)
    const bewaard = !poging.opnieuw && handleiding.suggestions
    const verzoek = bewaard ? Promise.resolve(bewaard) : getHandleidingVoorstellen(apparaat._id, poging.opnieuw)
    verzoek
      .then((a) => {
        if (weg) return
        setAntwoord(a)
        setGekozen(standaardKeuze(a, apparaat, bestaandeTitels))
        if (!bewaard) onOpgeslagen() // nieuwe voorstellen staan nu bij de handleiding: apparaat opnieuw ophalen
      })
      .catch((err) => !weg && setLaadFout(err.message))
    return () => {
      weg = true
    }
  }, [poging]) // eslint-disable-line react-hooks/exhaustive-deps

  function opnieuwLezen() {
    setAntwoord(null)
    setLaadFout(null)
    setPoging({ nummer: poging.nummer + 1, opnieuw: true })
  }

  function wissel(sleutel) {
    const nieuw = new Set(gekozen)
    if (nieuw.has(sleutel)) nieuw.delete(sleutel)
    else nieuw.add(sleutel)
    setGekozen(nieuw)
  }

  // Gegevens die al precies zo in de app staan, hoeven niet in de lijst
  const gegevens = antwoord
    ? [
        ...GEGEVENS.filter(([veld]) => antwoord[veld] && antwoord[veld] !== apparaat[veld]).map(([veld, label]) => ({
          sleutel: veld,
          label,
          waarde: antwoord[veld],
          nu: apparaat[veld],
        })),
        ...Object.entries(antwoord.specs ?? {})
          .filter(([label, waarde]) => apparaat.specs?.[label] !== waarde)
          .map(([label, waarde]) => ({ sleutel: `spec:${label}`, label, waarde, nu: apparaat.specs?.[label] })),
      ]
    : []

  const gekozenTaken = antwoord ? antwoord.tasks.filter((_, i) => gekozen.has(`taak:${i}`)) : []
  const gekozenGegevens = gegevens.filter((g) => gekozen.has(g.sleutel))
  const aantal = gekozenTaken.length + gekozenGegevens.length

  async function opslaan(sluit) {
    setBezig(true)
    setFout(null)
    try {
      if (gekozenGegevens.length > 0) {
        const wijziging = {}
        const specs = { ...(apparaat.specs ?? {}) }
        for (const g of gekozenGegevens) {
          if (g.sleutel.startsWith('spec:')) specs[g.label] = g.waarde
          else wijziging[g.sleutel] = g.waarde
        }
        if (gekozenGegevens.some((g) => g.sleutel.startsWith('spec:'))) wijziging.specs = specs
        await updateAsset(apparaat._id, wijziging)
      }
      await Promise.all(
        gekozenTaken.map((t) =>
          createTask({
            assetId: apparaat._id,
            title: t.title,
            every: t.every,
            unit: t.unit,
            nextDue: vanInputDatum(eersteKeer(laatst, t.every, t.unit)),
            notes: t.steps.join('\n') || null, // elke stap op een eigen regel: zo toont de app een stappenplan
            manualPage: t.page ?? null,
          }),
        ),
      )
      onOpgeslagen()
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel="Uit de handleiding"
      vol
      focusVeld={false}
      onSluit={onSluit}
      voet={
        antwoord
          ? ({ sluit }) => (
              <>
                <button type="button" className="btn" onClick={sluit}>Annuleren</button>
                <button type="button" className="btn btn--primair" onClick={() => opslaan(sluit)} disabled={bezig || aantal === 0}>
                  {bezig ? 'Opslaan…' : aantal === 0 ? 'Niets gekozen' : `Overnemen (${aantal})`}
                </button>
              </>
            )
          : undefined
      }
    >
      {!antwoord && !laadFout && (
        <div className="voorstellen__laden" role="status">
          <SparklesIcon aria-hidden />
          <strong>Claude leest de handleiding…</strong>
          <span>
            {handleiding.language
              ? `Alleen het ${handleiding.language === 'nl' ? 'Nederlandse' : 'Engelse'} deel, p. ${handleiding.firstPage}–${handleiding.lastPage}. `
              : ''}
            Dit duurt meestal een halve tot een hele minuut.
          </span>
        </div>
      )}

      {laadFout && (
        <div className="voorstellen__laden">
          <p className="formfout">{laadFout}</p>
          <button type="button" className="btn" onClick={opnieuwLezen}>
            <ArrowPathIcon aria-hidden />
            Opnieuw proberen
          </button>
        </div>
      )}

      {antwoord && (
        <div className="voorstellen velden">
          <section className="veld" aria-labelledby="kop-ai-taken">
            <span id="kop-ai-taken" className="veld__label">Onderhoud</span>
            {antwoord.tasks.length === 0 ? (
              <p className="zwak-tekst">Er staat geen terugkerend onderhoud in deze handleiding.</p>
            ) : (
              <ul className="kiezer__lijst">
                {antwoord.tasks.map((t, i) => {
                  const sleutel = `taak:${i}`
                  const aan = gekozen.has(sleutel)
                  return (
                    <li key={sleutel} className="voorstel">
                      <button type="button" className="kiezer__optie" aria-pressed={aan} onClick={() => wissel(sleutel)}>
                        <span className="kiezer__vink" aria-hidden>{aan && <CheckIcon />}</span>
                        <span className="voorstel__kop">
                          <span className="kiezer__titel">{t.title}</span>
                          <span className="voorstel__meta">
                            {interval(t.every, t.unit)}
                            {!t.intervalFromManual && ' (geschat)'}
                            {heeftAl(t) && <span className="tag">Heb je al</span>}
                          </span>
                          {t.condition && <span className="voorstel__voorwaarde">{t.condition}</span>}
                        </span>
                      </button>
                      <div className="voorstel__onder">
                        {t.steps.length > 0 && (
                          <details className="voorstel__stappen">
                            <summary>Wat moet er gebeuren ({t.steps.length} {t.steps.length === 1 ? 'stap' : 'stappen'})</summary>
                            <ol>
                              {t.steps.map((s, j) => <li key={j}>{s}</li>)}
                            </ol>
                          </details>
                        )}
                        {t.page && (
                          <button type="button" className="link-knop voorstel__bron" onClick={() => onLees(t.page)}>
                            <BookOpenIcon aria-hidden />
                            p. {t.page}
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {gekozenTaken.length > 0 && <LaatstGedaan waarde={laatst} onChange={setLaatst} />}

          {gegevens.length > 0 && (
            <section className="veld" aria-labelledby="kop-ai-gegevens">
              <span id="kop-ai-gegevens" className="veld__label">Gegevens van het apparaat</span>
              <ul className="kiezer__lijst">
                {gegevens.map((g) => {
                  const aan = gekozen.has(g.sleutel)
                  return (
                    <li key={g.sleutel}>
                      <button type="button" className="kiezer__optie" aria-pressed={aan} onClick={() => wissel(g.sleutel)}>
                        <span className="kiezer__vink" aria-hidden>{aan && <CheckIcon />}</span>
                        <span className="voorstel__kop">
                          <span className="voorstel__gegeven">
                            <span className="zwak-tekst">{g.label}</span> {g.waarde}
                          </span>
                          {g.nu && <span className="voorstel__voorwaarde">Nu: {g.nu}</span>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {fout && <p className="formfout">{fout}</p>}

          <p className="voorstellen__noot">
            Gelezen door Claude. Controleer de voorstellen; AI kan zich vergissen.{' '}
            <button type="button" className="link-knop" onClick={opnieuwLezen} disabled={bezig}>
              Opnieuw laten lezen
            </button>
          </p>
        </div>
      )}
    </Sheet>
  )
}

// Wat staat er aangevinkt als de voorstellen binnenkomen: alles wat nieuw is.
// Taken met een titel die je al hebt en gegevens die anders zijn dan wat er staat, laat je zelf aanzetten.
function standaardKeuze(a, apparaat, bestaandeTitels) {
  const aan = new Set()
  a.tasks.forEach((t, i) => !bestaandeTitels.has(t.title.trim().toLowerCase()) && aan.add(`taak:${i}`))
  for (const [veld] of GEGEVENS) if (a[veld] && !apparaat[veld]) aan.add(veld)
  for (const label of Object.keys(a.specs ?? {})) if (!(label in (apparaat.specs ?? {}))) aan.add(`spec:${label}`)
  return aan
}

export default HandleidingVoorstellenSheet
