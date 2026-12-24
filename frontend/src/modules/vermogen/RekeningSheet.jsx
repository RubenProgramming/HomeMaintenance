import { useState } from 'react'
import { createRekening, updateRekening } from './api'
import { naarInputDatum, vandaagInput, vanInputDatum } from '../../utils/datum'
import { bedragUitForm } from '../../utils/geld'
import { REKENING_SOORTEN } from './regels'
import GeldVeld from '../../ui/GeldVeld'
import Info from '../../ui/Info'
import KleinFormulier from '../../ui/KleinFormulier'
import MeerDetails from '../../ui/MeerDetails'

// Rekening, belegging, bezit of schuld toevoegen (rekening = null) of bewerken.
// Bij toevoegen meteen de stand van nu en die van 1 januari (die vraagt de aangifte).
// soort: waarmee het formulier begint bij toevoegen. onOpgeslagen(tekst)
function RekeningSheet({ rekening = null, soort: beginSoort = 'payment', onOpgeslagen, onSluit }) {
  const jaar = new Date().getFullYear()
  const [form, setForm] = useState({
    type: rekening?.type ?? beginSoort,
    name: rekening?.name ?? '',
    provider: rekening?.provider ?? '',
    number: rekening?.number ?? '',
    closedAt: naarInputDatum(rekening?.closedAt),
    notes: rekening?.notes ?? '',
    nu: '',
    begin: '',
  })
  const zet = (veld, waarde) => setForm((f) => ({ ...f, [veld]: waarde }))
  const wijzig = (e) => zet(e.target.name, e.target.value)
  const soort = REKENING_SOORTEN[form.type]
  const labelNu = soort.groep === 'bank' ? 'Saldo nu' : form.type === 'debt' || form.type === 'mortgage' ? 'Open bedrag nu' : 'Waarde nu'

  async function bewaar() {
    const gegevens = {
      type: form.type,
      name: form.name.trim(),
      provider: soort.van ? form.provider.trim() || null : null,
      number: form.number.trim() || null,
      notes: form.notes.trim() || null,
    }
    if (rekening) {
      await updateRekening(rekening._id, { ...gegevens, closedAt: vanInputDatum(form.closedAt) })
      return onOpgeslagen('Opgeslagen')
    }
    const nu = bedragUitForm(form.nu, labelNu)
    const begin = bedragUitForm(form.begin, `Op 1 januari ${jaar}`)
    await createRekening({
      ...gegevens,
      balances: [
        begin !== null && { date: `${jaar}-01-01T00:00:00Z`, amount: begin },
        nu !== null && { date: vanInputDatum(vandaagInput()), amount: nu },
      ].filter(Boolean),
    })
    onOpgeslagen(`${gegevens.name} toegevoegd`)
  }

  return (
    <KleinFormulier titel={rekening ? `${rekening.name} bewerken` : 'Toevoegen aan vermogen'} bewaar={bewaar} onSluit={onSluit} knop={rekening ? 'Opslaan' : 'Toevoegen'}>
      <label className="veld">
        <span className="veld__label">Soort {soort.uitleg && <Info>{soort.uitleg}</Info>}</span>
        <select className="invoer" name="type" value={form.type} onChange={wijzig}>
          {Object.entries(REKENING_SOORTEN).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <div className={soort.van ? 'velden__rij' : undefined}>
        <label className="veld">
          <span className="veld__label">Naam</span>
          <input className="invoer" name="name" value={form.name} onChange={wijzig} required maxLength={60} placeholder={soort.label} />
        </label>
        {soort.van && (
          <label className="veld">
            <span className="veld__label">{soort.van}</span>
            <input className="invoer" name="provider" value={form.provider} onChange={wijzig} maxLength={80} />
          </label>
        )}
      </div>
      {!rekening && (
        <div className="velden__rij">
          <GeldVeld label={labelNu} waarde={form.nu} onChange={(w) => zet('nu', w)} />
          <GeldVeld
            label={`Op 1 januari ${jaar}`}
            waarde={form.begin}
            onChange={(w) => zet('begin', w)}
            hint={soort.box3 ? 'Deze stand vraagt de aangifte. Weet je hem niet, laat het dan leeg: je kunt hem later invullen.' : 'Zo zie je hoe je vermogen dit jaar verandert. Mag leeg blijven.'}
          />
        </div>
      )}
      {rekening && (
        <label className="veld">
          <span className="veld__label">{soort.einde} <Info>Vanaf deze datum telt hij niet meer mee. De cijfers van eerdere jaren blijven bewaard.</Info></span>
          <input className="invoer" type="date" name="closedAt" value={form.closedAt} onChange={wijzig} />
        </label>
      )}
      <MeerDetails samenvatting={form.type === 'home' ? 'notities' : 'nummer, notities'} open={Boolean(rekening?.number || rekening?.notes)}>
        {form.type !== 'home' && (
          <label className="veld">
            <span className="veld__label">{soort.groep === 'bank' || soort.groep === 'beleggingen' ? 'Rekeningnummer' : 'Kenmerk'}</span>
            <input
              className="invoer cijfers"
              name="number"
              value={form.number}
              onChange={wijzig}
              maxLength={40}
              placeholder={rekening?.last4 && !rekening.number ? `•••• ${rekening.last4}` : undefined}
            />
          </label>
        )}
        <label className="veld">
          <span className="veld__label">Notities</span>
          <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} maxLength={4000} />
        </label>
      </MeerDetails>
    </KleinFormulier>
  )
}

export default RekeningSheet
