import { useState } from 'react'
import { CheckIcon, PlusIcon } from '@heroicons/react/20/solid'
import { createTask } from '../api'
import { eersteKeer, interval, vandaagInput, vanInputDatum } from '../utils/datum'
import { SNELKEUZES, voorstellenVoor } from '../utils/sjablonen'
import LaatstGedaan from './LaatstGedaan'
import './Formulier.css'
import './OnderhoudKiezer.css'

// "Welk onderhoud hoort hierbij?", direct na het toevoegen van een apparaat.
// Zo is een apparaat in één keer compleet, in plaats van "onvolledig" tot je later terugkomt.
// - Herkende taken (utils/sjablonen.js) staan klaar en zijn al aangevinkt: tik weg wat niet klopt.
// - "Eigen taak" voor alles wat de lijst niet kent.
// - "Laatst gedaan" geldt voor alle taken tegelijk; per taak aanpassen kan later.
//
// Props: apparaat, onKlaar(aantal) na opslaan, onOverslaan(): optioneel, toont een knop "Later"
function OnderhoudKiezer({ apparaat, onKlaar, onOverslaan }) {
  const [voorstellen] = useState(() => voorstellenVoor(apparaat.name))
  const [gekozen, setGekozen] = useState(() => new Set(voorstellen.map((v) => v.title)))
  const [eigen, setEigen] = useState(voorstellen.length === 0 ? { title: '', every: 1, unit: 'years' } : null)
  const [laatst, setLaatst] = useState({ soort: 'onbekend', datum: vandaagInput() })
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  const taken = [
    ...voorstellen.filter((v) => gekozen.has(v.title)),
    ...(eigen?.title.trim() ? [{ ...eigen, title: eigen.title.trim() }] : []),
  ]

  function wissel(titel) {
    const nieuw = new Set(gekozen)
    if (nieuw.has(titel)) nieuw.delete(titel)
    else nieuw.add(titel)
    setGekozen(nieuw)
  }

  async function opslaan() {
    setBezig(true)
    setFout(null)
    try {
      await Promise.all(
        taken.map((t) =>
          createTask({
            assetId: apparaat._id,
            title: t.title,
            every: Number(t.every),
            unit: t.unit,
            nextDue: vanInputDatum(eersteKeer(laatst, t.every, t.unit)),
            notes: t.notes ?? null, // standaarduitleg uit het voorstel (stappenplan)
          }),
        ),
      )
      onKlaar(taken.length)
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <div className="kiezer">
      <p className="kiezer__vraag">
        Welk onderhoud hoort bij <strong>{apparaat.name}</strong>?
      </p>

      {voorstellen.length > 0 && (
        <ul className="kiezer__lijst">
          {voorstellen.map((v) => {
            const aan = gekozen.has(v.title)
            return (
              <li key={v.title}>
                <button type="button" className="kiezer__optie" aria-pressed={aan} onClick={() => wissel(v.title)}>
                  <span className="kiezer__vink" aria-hidden>{aan && <CheckIcon />}</span>
                  <span className="kiezer__titel">{v.title}</span>
                  <span className="kiezer__interval">{interval(v.every, v.unit)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {eigen ? (
        <div className="kiezer__eigen velden">
          <label className="veld">
            <span className="veld__label">{voorstellen.length ? 'Eigen taak' : 'Wat moet er gebeuren?'}</span>
            <input
              className="invoer"
              value={eigen.title}
              onChange={(e) => setEigen({ ...eigen, title: e.target.value })}
              placeholder="Bijv. Filter vervangen"
            />
          </label>
          <div className="keuzes" role="group" aria-label="Hoe vaak">
            {SNELKEUZES.map((s) => (
              <button
                key={s.label}
                type="button"
                className="keuze"
                aria-pressed={eigen.every === s.every && eigen.unit === s.unit}
                onClick={() => setEigen({ ...eigen, every: s.every, unit: s.unit })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn--stil kiezer__toevoegen" onClick={() => setEigen({ title: '', every: 1, unit: 'years' })}>
          <PlusIcon aria-hidden />
          Eigen taak
        </button>
      )}

      {taken.length > 0 && <LaatstGedaan waarde={laatst} onChange={setLaatst} />}

      {fout && <p className="formfout">{fout}</p>}

      <div className="kiezer__knoppen">
        {onOverslaan && (
          <button type="button" className="btn btn--stil" onClick={onOverslaan} disabled={bezig}>
            Later
          </button>
        )}
        <button type="button" className="btn btn--primair" onClick={opslaan} disabled={bezig || taken.length === 0}>
          {bezig ? 'Opslaan…' : taken.length === 1 ? '1 taak toevoegen' : `${taken.length} taken toevoegen`}
        </button>
      </div>
    </div>
  )
}

export default OnderhoudKiezer
