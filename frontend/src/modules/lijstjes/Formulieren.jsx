import { useContext, useState } from 'react'
import { AppContext } from '../../ui/appContext'
import KleinFormulier from '../../ui/KleinFormulier'
import { naarInputDatum, vanInputDatum } from '../../utils/datum'
import { vanWie } from '../../utils/huishouden'
import { createLijst, createTaak, deleteTaak, updateLijst, updateTaak } from './api'
import { kopieStappen } from './regels'
import Stappen from './Stappen'

// Een taak bewerken: tekst, datum, notitie en op welk lijstje hij staat.
// De stappen worden meteen bewaard, de rest met Opslaan. onStappen(): er is een stap gewijzigd.
// onVerwijder(stappen): haalt de taak weg, met "Ongedaan maken" in de melding van de pagina
export function TaakSheet({ taak, lijst, lijsten, onOpgeslagen, onStappen, onVerwijder, onSluit }) {
  const { huishouden } = useContext(AppContext)
  const [form, setForm] = useState({ title: taak.title, datum: naarInputDatum(taak.dueDate), notes: taak.notes ?? '', lijst: lijst._id })
  const [stappen, setStappen] = useState(taak.steps)
  const wijzig = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  const naam = (l) => {
    const wie = vanWie(l, huishouden)
    return wie.vanMij ? l.name : `${l.name} (${wie.label.toLowerCase()})`
  }

  async function bewaar() {
    const gegevens = { title: form.title.trim(), dueDate: vanInputDatum(form.datum), notes: form.notes.trim() || null }
    if (form.lijst === lijst._id) {
      await updateTaak(lijst._id, taak.id, gegevens)
      return onOpgeslagen('Opgeslagen')
    }
    // Eerst erbij, dan pas weg: gaat het mis, dan staat hij dubbel in plaats van nergens
    await createTaak(form.lijst, { ...gegevens, steps: kopieStappen(stappen), done: Boolean(taak.doneAt) })
    await deleteTaak(lijst._id, taak.id)
    onOpgeslagen(`Verplaatst naar ${lijsten.find((l) => l._id === form.lijst).name}`)
  }

  return (
    <KleinFormulier titel="Taak bewerken" bewaar={bewaar} onSluit={onSluit}>
      <label className="veld">
        <span className="veld__label">Wat moet er gebeuren?</span>
        <input className="invoer" name="title" value={form.title} onChange={wijzig} required maxLength={200} autoComplete="off" />
      </label>
      <Stappen
        lijstId={lijst._id}
        taakId={taak.id}
        stappen={stappen}
        onWijzig={(nieuw) => {
          setStappen(nieuw)
          onStappen()
        }}
      />
      <div className="velden__rij">
        <label className="veld">
          <span className="veld__label">Datum</span>
          <input className="invoer" type="date" name="datum" value={form.datum} onChange={wijzig} />
        </label>
        {lijsten.length > 1 && (
          <label className="veld">
            <span className="veld__label">Lijstje</span>
            <select className="invoer" name="lijst" value={form.lijst} onChange={wijzig}>
              {lijsten.map((l) => <option key={l._id} value={l._id}>{naam(l)}</option>)}
            </select>
          </label>
        )}
      </div>
      <span className="veld__hint">Met een datum krijg je die ochtend een melding, als meldingen aan staan.</span>
      <label className="veld">
        <span className="veld__label">Notitie</span>
        <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} maxLength={2000} />
      </label>
      <button type="button" className="btn btn--weg" onClick={() => onVerwijder(stappen)}>Taak verwijderen</button>
    </KleinFormulier>
  )
}

// Een lijstje toevoegen (lijst = null) of een andere naam geven. onOpgeslagen(lijst)
export function LijstSheet({ lijst = null, onOpgeslagen, onSluit }) {
  const { huishouden } = useContext(AppContext)
  const [naam, setNaam] = useState(lijst?.name ?? '')
  const [gedeeld, setGedeeld] = useState(false)
  const { samen, anderen } = vanWie({}, huishouden)

  async function bewaar() {
    onOpgeslagen(lijst ? await updateLijst(lijst._id, { name: naam.trim() }) : await createLijst({ name: naam.trim(), shared: gedeeld }))
  }

  return (
    <KleinFormulier titel={lijst ? 'Naam wijzigen' : 'Lijstje toevoegen'} bewaar={bewaar} onSluit={onSluit} knop={lijst ? 'Opslaan' : 'Toevoegen'}>
      <label className="veld">
        <span className="veld__label">Naam</span>
        <input className="invoer" value={naam} onChange={(e) => setNaam(e.target.value)} required maxLength={60} autoComplete="off" placeholder="Bijv. Boodschappen" />
      </label>
      {!lijst && samen && (
        <label className="veld">
          <span className="veld__label">Voor wie</span>
          <select className="invoer" value={gedeeld ? 'samen' : 'ik'} onChange={(e) => setGedeeld(e.target.value === 'samen')}>
            <option value="ik">Alleen voor mij</option>
            <option value="samen">Samen met {anderen}</option>
          </select>
        </label>
      )}
    </KleinFormulier>
  )
}
