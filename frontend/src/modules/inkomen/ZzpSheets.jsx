import { useState } from 'react'
import { createBedrijf, createBoeking, updateBedrijf, updateBoeking } from './api'
import { ZZP_VORM } from '../aangifte/regels'
import { naarInputDatum, vandaagInput, vanInputDatum } from '../../utils/datum'
import { naarCenten, naarInvoer } from '../../utils/geld'
import DatumVeld from '../../ui/DatumVeld'
import GeldVeld from '../../ui/GeldVeld'
import Info from '../../ui/Info'
import KleinFormulier from '../../ui/KleinFormulier'

// Eigen onderneming toevoegen (bedrijf = null) of bewerken. onOpgeslagen(bedrijf, tekst)
export function BedrijfSheet({ bedrijf = null, onOpgeslagen, onSluit }) {
  const [form, setForm] = useState({
    name: bedrijf?.name ?? '',
    form: bedrijf?.form ?? 'other',
    kvk: bedrijf?.kvk ?? '',
    kor: bedrijf?.kor ?? false,
    notes: bedrijf?.notes ?? '',
  })
  const wijzig = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  async function bewaar() {
    const gegevens = { ...form, name: form.name.trim(), kvk: form.kvk.trim() || null, notes: form.notes.trim() || null }
    const klaar = bedrijf ? await updateBedrijf(bedrijf._id, gegevens) : await createBedrijf(gegevens)
    onOpgeslagen(klaar, bedrijf ? 'Opgeslagen' : `${klaar.name} toegevoegd`)
  }

  return (
    <KleinFormulier titel={bedrijf ? 'ZZP bewerken' : 'ZZP toevoegen'} bewaar={bewaar} onSluit={onSluit} knop={bedrijf ? 'Opslaan' : 'Toevoegen'}>
      <label className="veld">
        <span className="veld__label">Naam</span>
        <input className="invoer" name="name" value={form.name} onChange={wijzig} required maxLength={80} placeholder="Je bedrijfsnaam, of bijvoorbeeld Bijklussen" />
      </label>
      <label className="veld">
        <span className="veld__label">
          In de aangifte <Info>{ZZP_VORM[form.form].hint}</Info>
        </span>
        <select className="invoer" name="form" value={form.form} onChange={wijzig}>
          {Object.entries(ZZP_VORM).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <div className="velden__rij">
        <label className="veld">
          <span className="veld__label">KvK-nummer</span>
          <input className="invoer cijfers" name="kvk" value={form.kvk} onChange={wijzig} maxLength={20} inputMode="numeric" />
        </label>
        <label className="veld">
          <span className="veld__label">
            Btw <Info>Met de kleineondernemersregeling (KOR) reken je geen btw en doe je geen btw-aangiftes.</Info>
          </span>
          <select className="invoer" value={form.kor ? 'kor' : 'btw'} onChange={(e) => setForm((f) => ({ ...f, kor: e.target.value === 'kor' }))}>
            <option value="btw">Per kwartaal</option>
            <option value="kor">Geen (KOR)</option>
          </select>
        </label>
      </div>
      {bedrijf && (
        <label className="veld">
          <span className="veld__label">Notities</span>
          <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} maxLength={4000} />
        </label>
      )}
    </KleinFormulier>
  )
}

// Eén ontvangst of kosten, toevoegen (boeking = null) of bewerken. onOpgeslagen(tekst)
// jaar: het jaar dat je bekijkt. Is dat niet dit jaar, dan kies je zelf de dag.
export function BoekingSheet({ bedrijf, boeking = null, soort, jaar, onOpgeslagen, onSluit }) {
  const [bedrag, setBedrag] = useState(naarInvoer(boeking?.amount))
  const [omschrijving, setOmschrijving] = useState(boeking?.description ?? '')
  const vandaag = vandaagInput()
  const ditJaar = Number(vandaag.slice(0, 4)) === jaar
  const [datum, setDatum] = useState(boeking ? naarInputDatum(boeking.date) : ditJaar ? vandaag : '')
  const ontvangst = soort === 'revenue'
  const naam = ontvangst ? 'Ontvangst' : 'Kosten'

  async function bewaar() {
    const amount = naarCenten(bedrag)
    if (!amount) throw new Error('Vul een bedrag in, bijvoorbeeld 250.')
    const gegevens = { kind: soort, amount, date: vanInputDatum(datum), description: omschrijving.trim() || null }
    if (boeking) await updateBoeking(bedrijf._id, boeking.id, gegevens)
    else await createBoeking(bedrijf._id, gegevens)
    // Een ander jaar dan je bekijkt: zeggen waar het gebleven is
    const inJaar = Number(datum.slice(0, 4))
    onOpgeslagen(`${boeking ? 'Opgeslagen' : `${naam} toegevoegd`}${inJaar === jaar ? '' : `, bij ${inJaar}`}`)
  }

  return (
    <KleinFormulier titel={boeking ? `${naam} bewerken` : `${naam} toevoegen`} bewaar={bewaar} onSluit={onSluit} knop={boeking ? 'Opslaan' : 'Toevoegen'}>
      <GeldVeld
        label="Bedrag"
        hint={bedrijf.kor
          ? `Het hele bedrag${ontvangst ? '' : ', met btw: met de KOR krijg je die niet terug'}.`
          : `Zonder btw${ontvangst ? '' : ', als je die terugkrijgt'}.`}
        waarde={bedrag}
        onChange={setBedrag}
        required
      />
      <label className="veld">
        <span className="veld__label">{ontvangst ? 'Van wie of waarvoor' : 'Waarvoor'}</span>
        <input className="invoer" value={omschrijving} onChange={(e) => setOmschrijving(e.target.value)} maxLength={100} />
      </label>
      {boeking || !ditJaar ? (
        <label className="veld">
          <span className="veld__label">{ontvangst ? 'Ontvangen op' : 'Betaald op'}</span>
          <input className="invoer" type="date" value={datum} max={vandaag} onChange={(e) => setDatum(e.target.value)} required />
        </label>
      ) : (
        <DatumVeld label={ontvangst ? 'Ontvangen op' : 'Betaald op'} waarde={datum} onChange={setDatum} max={vandaag} />
      )}
    </KleinFormulier>
  )
}
