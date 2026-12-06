import { useState } from 'react'
import { createTask, getAssets, getTasks, updateTask } from '../api'
import { useApi } from '../hooks/useApi'
import { interval } from '../utils/datum'
import { eersteKeer, naarInputDatum, vandaagInput, vanInputDatum } from '../utils/datum'
import Sheet from './Sheet'
import LaatstGedaan from './LaatstGedaan'
import LinksVelden from './LinksVelden'
import { linksNaarVelden, schoneLinks } from '../utils/links'
import { SNELKEUZES, voorstellenVoor } from '../utils/sjablonen'
import './Formulier.css'


// Onderhoudstaak toevoegen of bewerken, met hetzelfde formulier.
// - nieuw:    <TaakSheet apparaat={apparaat} … />
// - bewerken: <TaakSheet taak={taak} apparaat={apparaat?} … />  (apparaat alleen voor de naam erboven)
function TaakSheet({ apparaat, taak: bestaand, onOpgeslagen, onSluit }) {
  const bewerken = Boolean(bestaand)
  // Het formulier werkt met tekst zoals in de velden staat ("2026-01-13"), niet met de backendvorm
  const [taak, setTaak] = useState(
    bewerken
      ? {
          title: bestaand.title,
          every: bestaand.every,
          unit: bestaand.unit,
          nextDue: naarInputDatum(bestaand.nextDue),
          notes: bestaand.notes ?? '',
          links: linksNaarVelden(bestaand.links),
        }
      : { title: '', every: 1, unit: 'years', nextDue: vandaagInput(), notes: '', links: [] },
  )
  // Alleen bij een nieuwe taak: wanneer was de vorige keer? Daaruit volgt de eerste datum.
  const [laatst, setLaatst] = useState({ soort: 'onbekend', datum: vandaagInput() })
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  // Gangbaar onderhoud voor dit soort apparaat (utils/sjablonen.js): één tik vult het formulier
  const voorstellen = !bewerken && apparaat ? voorstellenVoor(apparaat.name) : []

  // Je eigen taken bij andere apparaten: als voorstel tijdens het typen, en "overnemen"
  // haalt hoe vaak, de uitleg en de links erbij. Zo typ je dezelfde uitleg maar één keer.
  const { data: eerdereData } = useApi(
    () => (bewerken ? Promise.resolve(null) : Promise.all([getTasks(), getAssets(true)])),
    null,
    { bewaar: bewerken ? undefined : 'eerdere-taken' },
  )
  const eerdere = eerdereTaken(eerdereData, apparaat?._id)
  const [overgenomen, setOvergenomen] = useState(null)
  const zelfdeTitel = (t) => t.title.trim().toLowerCase() === taak.title.trim().toLowerCase()
  const match = taak.title.trim() && eerdere.find(zelfdeTitel)
  const toonOvernemen = match && overgenomen !== match._id && (match.notes || match.links?.length > 0)

  function overnemen() {
    setTaak({
      ...taak,
      title: match.title,
      every: match.every,
      unit: match.unit,
      notes: match.notes ?? '',
      links: linksNaarVelden(match.links),
    })
    setOvergenomen(match._id)
  }

  // Voorstel kiezen: titel, interval en de standaarduitleg. Zelf getypte uitleg blijft staan.
  function kiesVoorstel(v) {
    const eigenUitleg = taak.notes.trim() && !voorstellen.some((x) => x.notes === taak.notes)
    setTaak({ ...taak, title: v.title, every: v.every, unit: v.unit, notes: eigenUitleg ? taak.notes : (v.notes ?? '') })
  }

  function wijzig(e) {
    setTaak({ ...taak, [e.target.name]: e.target.value })
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    setBezig(true)
    setFout(null)
    const velden = {
      title: taak.title.trim(),
      every: Number(taak.every),
      unit: taak.unit,
      nextDue: vanInputDatum(bewerken ? taak.nextDue : eersteKeer(laatst, taak.every, taak.unit)),
      notes: taak.notes.trim() || null,
      links: schoneLinks(taak.links),
    }
    try {
      if (bewerken) {
        // Alleen sturen wat echt anders is (PATCH). Niets veranderd? Dan gewoon sluiten.
        const oud = {
          ...bestaand,
          nextDue: vanInputDatum(naarInputDatum(bestaand.nextDue)),
          notes: bestaand.notes ?? null,
          links: schoneLinks(bestaand.links ?? []),
        }
        // JSON-vergelijking, zodat ook lijsten (links) eerlijk worden vergeleken
        const wijzigingen = Object.fromEntries(
          Object.entries(velden).filter(([veld, waarde]) => JSON.stringify(waarde) !== JSON.stringify(oud[veld])),
        )
        if (Object.keys(wijzigingen).length > 0) await updateTask(bestaand._id, wijzigingen)
      } else {
        await createTask({ assetId: apparaat._id, ...velden })
      }
      onOpgeslagen?.()
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel={bewerken ? 'Taak bewerken' : 'Onderhoudstaak toevoegen'}
      onSluit={onSluit}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="submit" form="taak-form" className="btn btn--primair" disabled={bezig}>
            {bezig ? 'Opslaan…' : bewerken ? 'Opslaan' : 'Toevoegen'}
          </button>
        </>
      )}
    >
      {({ sluit }) => (
        <form id="taak-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {apparaat && <p className="gedempt-tekst">{apparaat.name}</p>}
          {voorstellen.length > 0 && (
            <div className="veld">
              <span className="veld__label">Voorstellen</span>
              <div className="keuzes">
                {voorstellen.map((v) => (
                  <button
                    key={v.title}
                    type="button"
                    className="keuze"
                    aria-pressed={taak.title === v.title}
                    onClick={() => kiesVoorstel(v)}
                  >
                    {v.title}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="veld">
            <span className="veld__label">Wat moet er gebeuren?</span>
            <input
              className="invoer"
              name="title"
              list="eerdere-taken"
              value={taak.title}
              onChange={wijzig}
              required
              placeholder="Bijv. Filter vervangen"
            />
            <datalist id="eerdere-taken">
              {eerdere.map((t) => <option key={t._id} value={t.title} />)}
            </datalist>
          </label>
          {toonOvernemen && (
            <div className="overnemen">
              <span>
                Je hebt <strong>{match.title}</strong> ook bij {match.apparaatNaam}
                {' · '}
                {interval(match.every, match.unit)}
                {match.notes && ', met uitleg'}
                {match.links?.length > 0 && `, ${match.links.length} ${match.links.length === 1 ? 'link' : 'links'}`}
              </span>
              <button type="button" className="btn" onClick={overnemen}>
                Overnemen
              </button>
            </div>
          )}

          <div className="veld">
            <span className="veld__label">Hoe vaak?</span>
            <div className="keuzes">
              {SNELKEUZES.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="keuze"
                  aria-pressed={Number(taak.every) === s.every && taak.unit === s.unit}
                  onClick={() => setTaak({ ...taak, every: s.every, unit: s.unit })}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="interval">
              <input className="invoer cijfers" type="number" min="1" name="every" value={taak.every} onChange={wijzig} required aria-label="Aantal" />
              <select className="invoer" name="unit" value={taak.unit} onChange={wijzig} aria-label="Eenheid">
                <option value="days">dagen</option>
                <option value="weeks">weken</option>
                <option value="months">maanden</option>
                <option value="years">jaar</option>
              </select>
            </div>
          </div>

          {bewerken ? (
            <label className="veld">
              <span className="veld__label">Volgende keer</span>
              <input className="invoer" type="date" name="nextDue" value={taak.nextDue} onChange={wijzig} required />
            </label>
          ) : (
            <LaatstGedaan waarde={laatst} onChange={setLaatst} volgende={eersteKeer(laatst, taak.every, taak.unit)} />
          )}

          <fieldset className="veldgroep">
            <legend className="veldgroep__titel">Uitleg en links <small className="zwak-tekst">optioneel</small></legend>
            <label className="veld">
              <span className="veld__label">
                Wat moet er precies gebeuren? <small>elke stap op een eigen regel</small>
              </span>
              <textarea
                className="invoer"
                name="notes"
                value={taak.notes}
                onChange={wijzig}
                rows={4}
                placeholder={'Bijv.\nStroom eraf\nRooster losschroeven\nFilter F7 vervangen'}
              />
            </label>
            <LinksVelden links={taak.links} onChange={(links) => setTaak({ ...taak, links })} />
          </fieldset>

          {fout && <p className="formfout">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}


// Eigen taken bij andere apparaten, één per titel (hoofdletters tellen niet mee).
// Bij dubbele titels wint die met de meeste uitleg en links.
function eerdereTaken(data, apparaatId) {
  if (!data) return []
  const [taken, apparaten] = data
  const naam = Object.fromEntries(apparaten.map((a) => [a._id, a.name]))
  const perTitel = new Map()
  for (const t of taken) {
    if (t.assetId === apparaatId || !naam[t.assetId]) continue
    const sleutel = t.title.trim().toLowerCase()
    const score = (x) => (x.notes ? 2 : 0) + (x.links?.length ? 1 : 0)
    const huidig = perTitel.get(sleutel)
    if (!huidig || score(t) > score(huidig)) perTitel.set(sleutel, { ...t, apparaatNaam: naam[t.assetId] })
  }
  return [...perTitel.values()].sort((a, b) => a.title.localeCompare(b.title, 'nl'))
}

export default TaakSheet
