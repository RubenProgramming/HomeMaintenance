import { useState } from 'react'
import { zetSituatie } from './api'
import { bedragUitForm, naarInvoer } from '../../utils/geld'
import GeldVeld from '../../ui/GeldVeld'
import Info from '../../ui/Info'
import KleinFormulier from '../../ui/KleinFormulier'

const JA_NEE = [['', 'Kies'], ['ja', 'Ja'], ['nee', 'Nee']]
const alsKeuze = (waarde) => (waarde == null ? '' : waarde ? 'ja' : 'nee')
const uitKeuze = (keuze) => (keuze === '' ? null : keuze === 'ja')

// Je situatie in één jaar. Wat er al in de app staat (known) is ingevuld; pas je het aan, dan geldt dat
// alleen voor Toeslagen. Zet je het weer op wat er in de app staat, dan volgt het de app weer.
function SituatieSheet({ jaar, situatie, onOpgeslagen, onSluit }) {
  const [form, setForm] = useState({
    partner: alsKeuze(situatie.partner),
    owner: alsKeuze(situatie.owner.value),
    ...Object.fromEntries(['income', 'partnerIncome', 'assets', 'partnerAssets', 'rent'].map((veld) => [veld, naarInvoer(situatie[veld].value)])),
  })
  const zet = (veld) => (waarde) => setForm((f) => ({ ...f, [veld]: waarde }))
  const partner = form.partner === 'ja'

  async function bewaar() {
    const bedrag = (veld, label) => {
      const waarde = bedragUitForm(form[veld], label)
      return waarde === situatie[veld].known ? null : waarde
    }
    const koop = uitKeuze(form.owner)
    await zetSituatie(jaar, {
      partner: uitKeuze(form.partner),
      income: bedrag('income', 'Je inkomen'),
      assets: bedrag('assets', 'Je vermogen'),
      partnerIncome: partner ? bedrag('partnerIncome', 'Inkomen partner') : null,
      partnerAssets: partner ? bedrag('partnerAssets', 'Vermogen partner') : null,
      owner: koop === situatie.owner.known ? null : koop,
      rent: koop === false ? bedrag('rent', 'Kale huur') : null,
    })
    onOpgeslagen('Opnieuw uitgerekend')
  }

  return (
    <KleinFormulier titel={`Je situatie in ${jaar}`} bewaar={bewaar} onSluit={onSluit}>
      <Keuze
        label="Heb je een toeslagpartner?"
        waarde={form.partner}
        onKies={zet('partner')}
        uitleg={<>
          Dat ben je als je getrouwd bent of een geregistreerd partnerschap hebt. Woon je samen, dan alleen met een
          samenlevingscontract van de notaris, samen een kind, samen een koophuis, of als je elkaars partner bent voor het pensioen.
        </>}
      />
      <div className={partner ? 'velden__rij' : undefined}>
        <GeldVeld label={partner ? 'Jouw inkomen' : 'Je inkomen'} waarde={form.income} onChange={zet('income')} hint={`Bruto in heel ${jaar}, na je pensioenpremie. ${situatie.income.note ?? 'Dit heet je toetsingsinkomen.'}`} />
        {partner && <GeldVeld label="Inkomen partner" waarde={form.partnerIncome} onChange={zet('partnerIncome')} />}
      </div>
      <div className={partner ? 'velden__rij' : undefined}>
        <GeldVeld label={partner ? 'Jouw vermogen' : 'Je vermogen'} waarde={form.assets} onChange={zet('assets')} hint={`Spaargeld en beleggingen min schulden, op 1 januari ${jaar}. ${situatie.assets.note ?? ''}`} />
        {partner && <GeldVeld label="Vermogen partner" waarde={form.partnerAssets} onChange={zet('partnerAssets')} />}
      </div>
      <div className={form.owner === 'nee' ? 'velden__rij' : undefined}>
        <Keuze label="Eigen huis?" waarde={form.owner} onKies={zet('owner')} />
        {form.owner === 'nee' && <GeldVeld label="Kale huur p/m" waarde={form.rent} onChange={zet('rent')} hint={situatie.rent.note ?? 'Zonder gas, water, licht en servicekosten.'} />}
      </div>
    </KleinFormulier>
  )
}

function Keuze({ label, waarde, onKies, uitleg }) {
  return (
    <label className="veld">
      <span className="veld__label">{label} {uitleg && <Info>{uitleg}</Info>}</span>
      <select className="invoer" aria-label={label} value={waarde} onChange={(e) => onKies(e.target.value)}>
        {JA_NEE.map(([id, tekst]) => <option key={id} value={id}>{tekst}</option>)}
      </select>
    </label>
  )
}

export default SituatieSheet
