import { useContext, useState } from 'react'
import { Link } from 'react-router'
import { CakeIcon, HomeIcon, UsersIcon } from '@heroicons/react/20/solid'
import { getSituatie, updateSituatie } from './api'
import { useApi } from '../../hooks/useApi'
import { useMelding } from '../../hooks/useMelding'
import { vorigePagina } from '../../hooks/useScrollPlek'
import { bedragUitForm, naarInvoer } from '../../utils/geld'
import { AppContext } from '../../ui/appContext'
import GeldVeld from '../../ui/GeldVeld'
import Kop from '../../ui/Kop'
import { LijstFout, LijstLaden } from '../../ui/LijstStatus'
import Melding from '../../ui/Melding'
import Personen from '../../ui/Personen'
import '../../ui/Formulier.css'
import '../../pages/Instellingen.css'

const RELATIES = [['single', 'Geen partner'], ['cohabiting', 'Samenwonend'], ['married', 'Getrouwd of geregistreerd partnerschap']]
const WONINGEN = [['own', 'Koophuis'], ['rent', 'Huurhuis']]
const JA_NEE = [['ja', 'Ja'], ['nee', 'Nee']]
const TOESLAGEN = '/financien/toeslagen'

// Alles over jezelf wat je maar één keer hoeft in te vullen. Elke keuze wordt meteen bewaard.
function MijnSituatie() {
  const { versie, ververs } = useContext(AppContext)
  const { data, traag, fout, herlaad } = useApi(getSituatie, versie, { bewaar: 'situatie' })
  const { melding, toon, sluit, ongedaan } = useMelding()
  // Wat je net koos, tot de pagina opnieuw geladen is
  const [net, setNet] = useState(null) // null | { bij: data, situatie }
  const [terug] = useState(() => (vorigePagina(TOESLAGEN) ? [TOESLAGEN, 'Toeslagen'] : ['/instellingen', 'Instellingen']))

  const kop = <Kop titel="Mijn situatie" terug={terug} />
  if (!data) return <>{kop}{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={4} />}</>

  const s = net?.bij === data ? net.situatie : data
  async function wijzig(wijziging) {
    setNet({ bij: data, situatie: { ...s, ...wijziging } })
    try {
      setNet({ bij: data, situatie: await updateSituatie(wijziging) })
      toon({ tekst: 'Opgeslagen' })
      ververs() // Toeslagen rekent hiermee
    } catch (err) {
      setNet({ bij: data, situatie: s })
      toon({ tekst: err.message, fout: true })
    }
  }
  const bedrag = (veld, label, hint, bekend = null) => (
    <BedragVeld
      key={`${veld}:${s[veld]}`}
      label={label}
      hint={hint}
      waarde={s[veld]}
      onBewaar={(centen) => wijzig({ [veld]: centen === bekend ? null : centen })}
      onFout={(tekst) => toon({ tekst, fout: true })}
    />
  )

  return (
    <>
      {kop}
      <section className="instelling" aria-labelledby="kop-partner">
        <div className="instelling__uitleg">
          <h2 id="kop-partner"><UsersIcon aria-hidden />Partner</h2>
          <p>Dit zie alleen jij.</p>
        </div>
        <div className="velden">
          <Keuze label="Relatie" opties={RELATIES} waarde={s.relation} onKies={(relation) => wijzig({ relation })} />
          {s.relation === 'cohabiting' && (
            <Keuze
              label="Hebben jullie samen iets vastgelegd?"
              opties={JA_NEE}
              waarde={s.bond == null ? null : s.bond ? 'ja' : 'nee'}
              onKies={(keuze) => wijzig({ bond: keuze && keuze === 'ja' })}
              onder="Ja als één van deze klopt: een samenlevingscontract van de notaris, samen een kind, samen een koophuis, of je bent elkaars partner voor het pensioen."
            />
          )}
          {s.askPartner && (
            <div className="velden__rij">
              {bedrag('partnerIncome', 'Inkomen partner', 'Bruto per jaar, na de pensioenpremie. Je vult dit zelf in, want het geld van een ander kan de app niet zien.')}
              {bedrag('partnerAssets', 'Vermogen partner', 'Spaargeld en beleggingen min schulden, op 1 januari. Een eigen huis telt niet mee.')}
            </div>
          )}
        </div>
      </section>

      <section className="instelling" aria-labelledby="kop-wonen">
        <div className="instelling__uitleg">
          <h2 id="kop-wonen"><HomeIcon aria-hidden />Wonen</h2>
          <p>Staat je huis bij <Link to="/financien/vermogen">Vermogen</Link> of je huur bij <Link to="/financien/lasten">Vaste lasten</Link>, dan is dit al ingevuld.</p>
        </div>
        <div className="velden">
          <div className="velden__rij">
            <Keuze label="Woning" opties={WONINGEN} waarde={s.home} onKies={(home) => wijzig({ home: home === s.homeKnown ? null : home })} />
            {s.home === 'rent' && bedrag('rent', 'Kale huur p/m', 'Zonder gas, water, licht en servicekosten.', s.rentKnown)}
          </div>
        </div>
      </section>

      <section className="instelling" aria-labelledby="kop-personen">
        <div className="instelling__uitleg">
          <h2 id="kop-personen"><CakeIcon aria-hidden />Gezin</h2>
          <p>Wie er in huis wonen, ook je kinderen, met hun geboortedatum. Iedereen in je huishouden ziet dit.</p>
        </div>
        <Personen toon={toon} />
      </section>

      <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} />
    </>
  )
}

function Keuze({ label, opties, waarde, onKies, onder }) {
  return (
    <label className="veld">
      <span className="veld__label">{label}</span>
      <select className="invoer" value={waarde ?? ''} onChange={(e) => onKies(e.target.value || null)}>
        <option value="">Kies</option>
        {opties.map(([id, tekst]) => <option key={id} value={id}>{tekst}</option>)}
      </select>
      {onder && <span className="veld__hint">{onder}</span>}
    </label>
  )
}

// Bewaart als je het veld verlaat of op Enter drukt
function BedragVeld({ label, hint, waarde, onBewaar, onFout }) {
  const [tekst, setTekst] = useState(() => naarInvoer(waarde))
  function bewaar() {
    try {
      const centen = bedragUitForm(tekst, label)
      if (centen !== waarde) onBewaar(centen)
    } catch (err) {
      onFout(err.message)
    }
  }
  return <GeldVeld label={label} hint={hint} waarde={tekst} onChange={setTekst} onBlur={bewaar} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
}

export default MijnSituatie
