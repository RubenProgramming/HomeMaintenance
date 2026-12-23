import { useState } from 'react'
import { DocumentArrowUpIcon, PlusIcon } from '@heroicons/react/24/outline'
import { BoltIcon, CheckIcon, PencilSquareIcon, TrashIcon } from '@heroicons/react/20/solid'
import { useMelding } from '../hooks/useMelding'
import { euro } from '../utils/geld'
import GeldVeld from '../ui/GeldVeld'
import HuisTegel from '../modules/huis/HuisTegel'
import Info from '../ui/Info'
import KeuzeLijst from '../ui/KeuzeLijst'
import KeuzeVeld from '../ui/KeuzeVeld'
import Kop from '../ui/Kop'
import Kopieer from '../ui/Kopieer'
import Melding from '../ui/Melding'
import Rij, { GroepKop, Label } from '../ui/Rij'
import VerwijderSheet from '../ui/VerwijderSheet'
import '../ui/Formulier.css'
import './Bouwstenen.css'

// Alle bouwstenen van de app naast elkaar, met verzonnen gegevens. Pas je er een aan, kijk dan hier
// of alles nog bij elkaar hoort (licht, donker, telefoon en desktop). Adres: /bouwstenen.
const over = (dagen) => ({ title: 'Filter schoonmaken', nextDue: new Date(Date.now() + dagen * 86400000).toISOString() })

function Bouwstenen() {
  const { melding, toon, sluit, ongedaan } = useMelding()
  const [naam, setNaam] = useState('')
  const [bedrag, setBedrag] = useState('')
  const [categorie, setCategorie] = useState('Energie')
  const [weg, setWeg] = useState(false)
  const niets = () => {}

  return (
    <>
      <Kop titel="Bouwstenen" terug={['/', 'Mijn huis']} />

      <Deel titel="Knoppen">
        <div className="bouw__regel">
          <button type="button" className="btn btn--primair">Opslaan</button>
          <button type="button" className="btn"><PencilSquareIcon aria-hidden />Bewerken</button>
          <button type="button" className="btn btn--stil">Annuleren</button>
          <button type="button" className="btn btn--weg"><TrashIcon aria-hidden />Verwijderen</button>
          <button type="button" className="btn btn--primair btn--icoon" aria-label="Toevoegen"><PlusIcon aria-hidden /></button>
          <button type="button" className="btn btn--primair" disabled>Uit</button>
        </div>
      </Deel>

      <Deel titel="Labels">
        <div className="bouw__regel">
          <Label toon="rood">4 dagen te laat</Label>
          <Label toon="amber">Binnenkort</Label>
          <Label toon="info">Onvolledig</Label>
          <Label>Niet nodig</Label>
        </div>
      </Deel>

      <Deel titel="Lijst">
        <div className="lijst">
          <div className="groep">
            <GroepKop titel="Energie" icoon={BoltIcon} aantal={2} info={<Info>Uitleg staat achter het icoontje.</Info>}>{euro(21250)} <small>p/m</small></GroepKop>
            <Rij titel="Stroom en gas" naar="/bouwstenen" meta="Aanbieder · Lopende rekening" labels={<Label toon="rood">Opzeggen binnen 9 dagen</Label>} bedrag={euro(16500)} klein="p/m" />
            <Rij titel="Water" naar="/bouwstenen" bedrag={euro(4750)} klein="p/m" />
          </div>
          <div className="groep">
            <GroepKop titel="Andere vormen" />
            <Rij titel="Jaaropgave" onOpen={niets} meta="Nog toe te voegen" achter={<button type="button" className="btn btn--stil btn--icoon rij__achter" aria-label="Document toevoegen"><DocumentArrowUpIcon aria-hidden /></button>} />
            <Rij titel="Tandarts" onOpen={niets} meta="1 document" bedrag={euro(34000)} achter={<span className="rij__achter rij__klaar"><CheckIcon aria-hidden /></span>} />
            <Rij titel="Niet meegeteld" onOpen={niets} uit labels={<Label>Niet nodig</Label>} achter={<span className="rij__achter" />} />
            <Rij titel="Om te kopiëren" achter={<Kopieer centen={12000} wat="Voorbeeld" toon={toon} />} />
          </div>
        </div>
      </Deel>

      <Deel titel="Tegels">
        <div className="huistegels">
          <HuisTegel apparaat={{ name: 'Te laat' }} taak={over(-4)} status="telaat" extra={1} onOpen={niets} />
          <HuisTegel apparaat={{ name: 'Deze week' }} taak={over(3)} status="week" onOpen={niets} />
          <HuisTegel apparaat={{ name: 'In orde' }} taak={over(90)} status="later" onOpen={niets} />
          <HuisTegel apparaat={{ name: 'Leeg' }} taak={null} status="leeg" onOpen={niets} />
        </div>
      </Deel>

      <Deel titel="Velden">
        <div className="velden">
          <label className="veld">
            <span className="veld__label">Naam</span>
            <input className="invoer" value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="Bijv. Zorgverzekering" />
          </label>
          <div className="velden__rij">
            <GeldVeld label="Bedrag" hint="Wat er elke keer afgaat." waarde={bedrag} onChange={setBedrag} />
            <KeuzeVeld label="Categorie" opties={['Energie', 'Wonen']} waarde={categorie} onChange={setCategorie} />
          </div>
        </div>
      </Deel>

      <Deel titel="Een paar keuzes">
        <KeuzeLijst
          label="Voorbeeld"
          opties={[
            { label: 'Morgen', bij: '23 dec 2026', onKies: niets },
            { label: 'Over 1 week', bij: '29 dec 2026', gekozen: true, onKies: niets },
            { label: 'Andere datum…', onKies: niets },
          ]}
        />
      </Deel>

      <Deel titel="Verwijderen">
        <div className="bouw__regel">
          <button type="button" className="btn btn--weg" onClick={() => setWeg(true)}><TrashIcon aria-hidden />Eerst vragen</button>
          <button type="button" className="btn btn--weg" onClick={() => toon({ tekst: 'Bonus verwijderd', ongedaan: async () => toon({ tekst: 'Bonus teruggezet' }) })}>
            <TrashIcon aria-hidden />
            Meteen, met ongedaan maken
          </button>
        </div>
      </Deel>

      {weg && (
        <VerwijderSheet titel="Rekening verwijderen?" actie={async () => {}} onSluit={() => setWeg(false)} tip="Heb je hem niet meer, vul dan liever een einddatum in.">
          <strong>Spaarrekening</strong> verdwijnt definitief, met de cijfers bij Aangifte.
        </VerwijderSheet>
      )}
      <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} />
    </>
  )
}

function Deel({ titel, children }) {
  return (
    <section className="bouw__deel">
      <h2>{titel}</h2>
      {children}
    </section>
  )
}

export default Bouwstenen
