import { useState } from 'react'
import { createLog, deleteLog, updateLog } from './api'
import { formatDatum, naarInputDatum, vandaagInput, vanInputDatum } from '../../utils/datum'
import { naarCenten, naarInvoer } from '../../utils/geld'
import { bewaarLogFotos } from './bestandregels'
import DatumVeld from '../../ui/DatumVeld'
import DoorWieVeld from './DoorWieVeld'
import GeldVeld from '../../ui/GeldVeld'
import FormVoet from '../../ui/FormVoet'
import Sheet from '../../ui/Sheet'
import VerwijderSheet from '../../ui/VerwijderSheet'
import FotoKiezer from './FotoKiezer'
import '../../ui/Formulier.css'

// Logregel vastleggen of bewerken. Eén sheet voor allebei:
// - log = null: los onderhoud vastleggen (reparatie, storing, klus zonder vaste taak).
//   Dan is "Wat is er gedaan" verplicht.
// - log = bestaande regel: corrigeren. Bij een afgevinkte taak (log.taskId) heeft de regel
//   geen eigen titel; dan tonen we de taaknaam (taakTitel) in plaats van het titelveld.
// - apparaatId: nodig bij nieuw (POST /assets/{id}/logs)
// - onOpgeslagen(): na opslaan, bijv. herlaad()
function LogSheet({ apparaatId, log = null, taakTitel, onOpgeslagen, onSluit }) {
  const nieuw = log === null
  const afvinkLog = !nieuw && Boolean(log.taskId)

  // Zo staat het in het formulier (allemaal tekst, want zo werken invoervelden)
  const begin = {
    title: log?.title ?? '',
    doneAt: nieuw ? vandaagInput() : naarInputDatum(log.doneAt),
    performedBy: log?.performedBy ?? '',
    cost: naarInvoer(log?.cost),
    notes: log?.notes ?? '',
  }
  const [form, setForm] = useState(begin)
  // Foto's: welke bestaande blijven, en welke nieuwe erbij komen (bewaard bij Opslaan)
  const [blijven, setBlijven] = useState(log?.attachments ?? [])
  const [nieuweFotos, setNieuweFotos] = useState([])
  const [klaar, setKlaar] = useState(false) // opgeslagen, maar een foto lukte niet: knop wordt Sluiten
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  function wijzig(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  // Formulier -> wat de backend verwacht. Lege velden als null, zodat ze in MongoDB netjes leeg zijn.
  function naarBackend(f) {
    return {
      title: f.title.trim(),
      doneAt: vanInputDatum(f.doneAt),
      performedBy: f.performedBy.trim() || null,
      cost: naarCenten(f.cost),
      notes: f.notes.trim() || null,
    }
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    if (klaar) return sluit()
    if (form.cost.trim() && naarCenten(form.cost) === null) return setFout('Vul een geldig bedrag in, bijvoorbeeld 42,50.')
    setBezig(true)
    setFout(null)
    const gegevens = naarBackend(form)
    if (afvinkLog) delete gegevens.title // afgevinkte taak: titel komt van de taak

    try {
      let logId = log?._id
      if (nieuw) {
        logId = (await createLog(apparaatId, gegevens))._id
      } else {
        // Alleen sturen wat echt veranderd is. Belangrijk voor de datum: een snelle afvinking
        // heeft ook een tijd, en die willen we niet zomaar op middernacht zetten
        // (dat zou ook de volgende datum van de taak laten verschuiven).
        const oud = naarBackend(begin)
        const wijzigingen = Object.fromEntries(
          Object.entries(gegevens).filter(([veld, waarde]) => waarde !== oud[veld]),
        )
        if (Object.keys(wijzigingen).length > 0) await updateLog(log._id, wijzigingen)
      }
      try {
        const weg = (log?.attachments ?? []).filter((id) => !blijven.includes(id))
        await bewaarLogFotos(logId, { nieuw: nieuweFotos, weg })
      } catch (err) {
        // De regel zelf staat er al: niet nog een keer opslaan (dan heb je hem dubbel)
        onOpgeslagen?.()
        setFout(`De regel is opgeslagen, maar een foto niet: ${err.message}. Bewerk de regel om het nog eens te proberen.`)
        setKlaar(true)
        setBezig(false)
        return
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
      titel={nieuw ? 'Vastleggen in logboek' : 'Logregel bewerken'}
      onSluit={onSluit}
      voet={({ sluit }) => <FormVoet sluit={sluit} form="log-form" knop={klaar ? 'Sluiten' : nieuw ? 'Toevoegen' : 'Opslaan'} bezig={bezig} />}
    >
      {({ sluit }) => (
        <form id="log-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {afvinkLog ? (
            <p className="afronden__taak">{taakTitel ?? 'Onderhoud'}</p>
          ) : (
            <label className="veld">
              <span className="veld__label">Wat is er gedaan</span>
              <input
                className="invoer"
                name="title"
                value={form.title}
                onChange={wijzig}
                placeholder="Pomp vervangen, storing verholpen, …"
                maxLength={120}
                required
              />
            </label>
          )}
          <div className="velden__rij">
            <DatumVeld label="Datum" waarde={form.doneAt} onChange={(doneAt) => setForm({ ...form, doneAt })} max={vandaagInput()} />
            <GeldVeld label="Kosten" waarde={form.cost} onChange={(cost) => setForm({ ...form, cost })} />
          </div>
          <DoorWieVeld waarde={form.performedBy} onChange={(performedBy) => setForm({ ...form, performedBy })} />
          <label className="veld">
            <span className="veld__label">Notitie</span>
            <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} rows={3} />
          </label>
          <FotoKiezer bestaand={blijven} onBestaand={setBlijven} nieuw={nieuweFotos} onNieuw={setNieuweFotos} />
          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

// Verwijderen is definitief (geen prullenbak), dus eerst bevestigen.
// - titel: wat er in de regel staat (eigen titel of taaknaam)
// - onVerwijderd(): na verwijderen, bijv. herlaad()
export function LogVerwijderenSheet({ log, titel, onVerwijderd, onSluit }) {
  return (
    <VerwijderSheet
      titel="Logregel verwijderen?"
      actie={() => deleteLog(log._id)}
      onVerwijderd={onVerwijderd}
      onSluit={onSluit}
      tip={log.taskId && 'Was dit de laatste keer dat de taak is afgevinkt, dan springt de volgende datum terug naar wat hij daarvoor was.'}
    >
      <strong>{titel}</strong> van {formatDatum(log.doneAt)} verdwijnt definitief uit het logboek.
    </VerwijderSheet>
  )
}

export default LogSheet
