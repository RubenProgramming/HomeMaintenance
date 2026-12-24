import { useContext, useState } from 'react'
import { PlusIcon } from '@heroicons/react/24/outline'
import { createPersoon, deletePersoon, getPersonen, updatePersoon } from '../api'
import { useApi } from '../hooks/useApi'
import { formatDatum, naarInputDatum, vandaagInput, vanInputDatum } from '../utils/datum'
import { AppContext } from './appContext'
import KleinFormulier from './KleinFormulier'
import Rij, { Label } from './Rij'
import './HuishoudenInstelling.css'

const SOORTEN = { child: 'Kind', adult: 'Volwassene' }
const naamVan = (p) => p.name || (p.me ? 'Jij' : SOORTEN[p.kind])

// Wie er in huis wonen, met hun geboortedatum (backend/kern/personen.py). Tik op een naam om te wijzigen.
// toon: van useMelding. Na een wijziging ververst de hele app, want andere pagina's rekenen ermee.
function Personen({ toon }) {
  const { versie, ververs } = useContext(AppContext)
  const { data, fout } = useApi(getPersonen, versie, { bewaar: 'personen' })
  const [open, setOpen] = useState(null) // null | {} (nieuw) | persoon

  if (!data) return fout ? <p className="gedempt-tekst">{fout}</p> : <div className="huishouden" aria-busy="true"><div className="skelet" style={{ width: '60%', height: 14 }} /></div>
  return (
    <div className="huishouden">
      <div className="lijst">
        {data.map((p, i) => (
          <Rij
            key={p._id}
            index={i}
            titel={naamVan(p)}
            onOpen={() => setOpen(p)}
            meta={p.kind === 'child' && SOORTEN.child}
            labels={p.me && p.name && <Label>Jij</Label>}
            bedrag={p.birthDate ? formatDatum(p.birthDate) : <span className="zwak-tekst">Geboortedatum</span>}
          />
        ))}
      </div>
      <button type="button" className="btn" onClick={() => setOpen({})}>
        <PlusIcon aria-hidden />
        Iemand toevoegen
      </button>
      {open && (
        <PersoonSheet
          persoon={open._id ? open : null}
          onKlaar={(melding) => {
            ververs()
            toon(melding)
          }}
          onSluit={() => setOpen(null)}
        />
      )}
    </div>
  )
}

// persoon: null = toevoegen. onKlaar({ tekst, ongedaan })
export function PersoonSheet({ persoon, onKlaar, onSluit }) {
  const [naam, setNaam] = useState(persoon?.name ?? '')
  const [soort, setSoort] = useState(persoon?.kind ?? 'child')
  const [geboren, setGeboren] = useState(naarInputDatum(persoon?.birthDate))

  async function bewaar() {
    // De naam van wie kan inloggen kan een lang e-mailadres zijn; de backend neemt hem niet over
    const gegevens = { name: naam.trim().slice(0, 40), kind: soort, birthDate: vanInputDatum(geboren) }
    if (persoon) await updatePersoon(persoon._id, gegevens)
    else await createPersoon(gegevens)
    onKlaar({ tekst: persoon ? 'Opgeslagen' : `${gegevens.name} toegevoegd` })
  }
  async function verwijder() {
    await deletePersoon(persoon._id)
    onSluit()
    const { name, kind, birthDate } = persoon
    onKlaar({
      tekst: `${name} verwijderd`,
      ongedaan: async () => {
        await createPersoon({ name, kind, birthDate })
        onKlaar({ tekst: `${name} staat er weer bij` })
      },
    })
  }

  return (
    <KleinFormulier titel={persoon ? naamVan(persoon) : 'Iemand toevoegen'} bewaar={bewaar} onSluit={onSluit} knop={persoon ? 'Opslaan' : 'Toevoegen'}>
      {!persoon?.member && (
        <div className="velden__rij">
          <label className="veld">
            <span className="veld__label">Naam</span>
            <input className="invoer" value={naam} onChange={(e) => setNaam(e.target.value)} required maxLength={40} autoComplete="off" />
          </label>
          <label className="veld">
            <span className="veld__label">Wie</span>
            <select className="invoer" value={soort} onChange={(e) => setSoort(e.target.value)}>
              {Object.entries(SOORTEN).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </div>
      )}
      <label className="veld">
        <span className="veld__label">Geboortedatum</span>
        <input className="invoer" type="date" value={geboren} onChange={(e) => setGeboren(e.target.value)} min="1900-01-01" max={vandaagInput()} />
      </label>
      {persoon && !persoon.member && (
        <button type="button" className="btn btn--weg" onClick={() => verwijder().catch((err) => onKlaar({ tekst: err.message, fout: true }))}>
          {persoon.name} verwijderen
        </button>
      )}
    </KleinFormulier>
  )
}

export default Personen
