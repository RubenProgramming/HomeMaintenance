import { useContext, useState } from 'react'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid'
import { createRekening, deleteRekening, getRekeningen, updateRekening } from '../api'
import { useApi } from '../hooks/useApi'
import { AppContext } from './appContext'
import Popmenu from './Popmenu'
import Sheet from './Sheet'
import { LijstFout, LijstLaden } from './LijstStatus'
import './Lijst.css'
import './Formulier.css'
import './LabelBeheer.css'

// Rekeningen waarvan je vaste lasten betaald worden (Instellingen).
// Alleen een naam en, als je wilt, de laatste 4 cijfers om ze uit elkaar te houden.
// Het volledige rekeningnummer is niet nodig en bewaren we dus ook niet.
function RekeningBeheer({ toon }) {
  const { ververs } = useContext(AppContext)
  const { data: rekeningen, traag, fout, herlaad } = useApi(getRekeningen, null, { bewaar: 'rekeningen' })
  const [nieuw, setNieuw] = useState('')
  const [bewerk, setBewerk] = useState(null)

  if (fout && !rekeningen) return <LijstFout melding={fout} opnieuw={herlaad} />
  if (!rekeningen) return traag ? <LijstLaden rijen={2} /> : null

  function klaar(tekst) {
    herlaad()
    ververs()
    if (tekst) toon({ tekst })
  }

  async function toevoegen(e) {
    e.preventDefault()
    const naam = nieuw.trim()
    if (!naam) return
    try {
      await createRekening({ name: naam })
      setNieuw('')
      klaar()
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    }
  }

  async function verwijder(rekening) {
    const n = rekening.contractCount
    if (n > 0 && !window.confirm(`${rekening.name} verwijderen? ${n === 1 ? 'Eén contract' : `${n} contracten`} blijft bestaan, maar zonder rekening.`)) return
    try {
      await deleteRekening(rekening._id)
      klaar(`${rekening.name} verwijderd`)
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    }
  }

  return (
    <>
      <div className="lijst">
        {rekeningen.map((r, i) => (
          <div key={r._id} className="rij-wrap" style={{ '--i': Math.min(i, 12) }}>
            <div className="rij-clip">
              <div className="rij label-rij">
                <button type="button" className="label-rij__naam" onClick={() => setBewerk(r)} title="Bewerken">
                  {r.name}
                  {r.last4 && <span className="zwak-tekst cijfers"> · •••• {r.last4}</span>}
                </button>
                <span className="rij__meta cijfers">
                  {r.contractCount === 0 ? 'leeg' : `${r.contractCount} ${r.contractCount === 1 ? 'contract' : 'contracten'}`}
                </span>
                <Popmenu
                  label={`Acties voor ${r.name}`}
                  items={[
                    { label: 'Bewerken', icoon: PencilSquareIcon, onKies: () => setBewerk(r) },
                    { label: 'Verwijderen', icoon: TrashIcon, onKies: () => verwijder(r) },
                  ]}
                />
              </div>
            </div>
          </div>
        ))}
        <form className="rij label-nieuw" onSubmit={toevoegen}>
          <PlusIcon aria-hidden />
          <input
            className="label-nieuw__invoer"
            value={nieuw}
            onChange={(e) => setNieuw(e.target.value)}
            placeholder="Nieuwe rekening, bijv. Gezamenlijke rekening"
            aria-label="Nieuwe rekening"
            maxLength={60}
          />
          {nieuw.trim() && <button type="submit" className="btn btn--primair">Toevoegen</button>}
        </form>
      </div>

      {bewerk && <RekeningSheet rekening={bewerk} onOpgeslagen={() => klaar('Opgeslagen')} onSluit={() => setBewerk(null)} />}
    </>
  )
}

function RekeningSheet({ rekening, onOpgeslagen, onSluit }) {
  const [naam, setNaam] = useState(rekening.name)
  const [last4, setLast4] = useState(rekening.last4 ?? '')
  const [fout, setFout] = useState(null)

  async function opslaan(e, sluit) {
    e.preventDefault()
    if (last4 && !/^\d{4}$/.test(last4)) return setFout('Vul precies 4 cijfers in, of laat het leeg.')
    try {
      await updateRekening(rekening._id, { name: naam.trim(), last4: last4 || null })
      onOpgeslagen()
      sluit()
    } catch (err) {
      setFout(err.message)
    }
  }

  return (
    <Sheet
      titel="Rekening bewerken"
      onSluit={onSluit}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="submit" form="rekening-form" className="btn btn--primair">Opslaan</button>
        </>
      )}
    >
      {({ sluit }) => (
        <form id="rekening-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          <label className="veld">
            <span className="veld__label">Naam</span>
            <input className="invoer" value={naam} onChange={(e) => setNaam(e.target.value)} required maxLength={60} />
          </label>
          <label className="veld">
            <span className="veld__label">Laatste 4 cijfers <small>optioneel</small></span>
            <input className="invoer cijfers" inputMode="numeric" value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1234" />
            <span className="veld__hint">Alleen om rekeningen uit elkaar te houden. Het volledige nummer is niet nodig.</span>
          </label>
          {fout && <p className="formfout">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default RekeningBeheer
