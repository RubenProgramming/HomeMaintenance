import { useState } from 'react'
import { vandaagInput, vanInputDatum } from '../../utils/datum'
import { naarCenten } from '../../utils/geld'
import DatumVeld from '../../ui/DatumVeld'
import DoorWieVeld from './DoorWieVeld'
import GeldVeld from '../../ui/GeldVeld'
import FormVoet from '../../ui/FormVoet'
import Sheet from '../../ui/Sheet'
import FotoKiezer from './FotoKiezer'
import '../../ui/Formulier.css'

// "Afronden met details": datum, wie, kosten, notitie en foto's.
// Voor de snelle weg is er het vinkje; dit is voor klussen die je wilt vastleggen
// (monteur geweest, onderdeel gekocht). Opslaan gaat via afvinken uit useAfvinken.
function AfrondenSheet({ taak, onAfvinken, onSluit }) {
  const [form, setForm] = useState({ doneAt: vandaagInput(), performedBy: '', cost: '', notes: '' })
  const [fotos, setFotos] = useState([])
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  function wijzig(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    if (form.cost.trim() && naarCenten(form.cost) === null) return setFout('Vul een geldig bedrag in, bijvoorbeeld 42,50.')
    setFout(null)
    setBezig(true)
    // Lege velden als null, zodat ze in MongoDB netjes leeg zijn
    const gelukt = await onAfvinken(taak, {
      doneAt: vanInputDatum(form.doneAt),
      performedBy: form.performedBy.trim() || null,
      cost: naarCenten(form.cost),
      notes: form.notes.trim() || null,
    }, fotos)
    if (gelukt) sluit()
    else setBezig(false) // de fout staat in de melding onderin
  }

  return (
    <Sheet
      titel="Afronden"
      onSluit={onSluit}
      voet={({ sluit }) => <FormVoet sluit={sluit} form="afronden-form" knop="Afronden" bezig={bezig} />}
    >
      {({ sluit }) => (
        <form id="afronden-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          <p className="afronden__taak">{taak.title}</p>
          <div className="velden__rij">
            <DatumVeld label="Uitgevoerd op" waarde={form.doneAt} onChange={(doneAt) => setForm({ ...form, doneAt })} max={vandaagInput()} />
            <GeldVeld label="Kosten" waarde={form.cost} onChange={(cost) => setForm({ ...form, cost })} />
          </div>
          <DoorWieVeld waarde={form.performedBy} onChange={(performedBy) => setForm({ ...form, performedBy })} />
          <label className="veld">
            <span className="veld__label">Notitie</span>
            <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} rows={3} />
          </label>
          <FotoKiezer nieuw={fotos} onNieuw={setFotos} />
          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default AfrondenSheet
