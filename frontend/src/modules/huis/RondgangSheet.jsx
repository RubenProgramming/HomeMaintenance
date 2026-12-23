import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ArrowsRightLeftIcon } from '@heroicons/react/20/solid'
import { getLabels } from '../../api'
import { createAsset, getAssets, getTasks } from './api'
import { useApi } from '../../hooks/useApi'
import { ruimteNamen, staatIn } from './ruimtes'
import Sheet from '../../ui/Sheet'
import OnderhoudKiezer from './OnderhoudKiezer'
import '../../ui/Formulier.css'
import '../../ui/Lijst.css'
import './Rondgang.css'

// "Apparaten toevoegen" als ronde door het huis: kies de ruimte waar je staat,
// tik namen in, één voor één. Na elk apparaat vraagt de app meteen welk onderhoud erbij hoort
// (OnderhoudKiezer), zodat het niet "onvolledig" blijft. Merk en details vul je later aan.
// Op mobiel bijna schermvullend (vol), want je loopt er even mee rond.
function RondgangSheet({ onSluit }) {
  const navigate = useNavigate()
  const [ruimte, setRuimte] = useState(null)
  const { data, herlaad } = useApi(() =>
    Promise.all([getAssets(), getTasks(), getLabels('rooms')]).then(([apparaten, taken, ruimtes]) => ({
      apparaten,
      taken,
      ruimtes,
    })),
    null,
    { bewaar: 'rondgang' },
  )
  const apparaten = data?.apparaten ?? []
  const metTaak = new Set((data?.taken ?? []).map((t) => t.assetId))

  return (
    <Sheet
      titel="Apparaten toevoegen"
      onSluit={onSluit}
      vol
      focusVeld={false}
      voet={({ sluit }) =>
        ruimte ? (
          <button type="button" className="btn btn--primair" onClick={sluit}>Klaar</button>
        ) : (
          <button
            type="button"
            className="btn"
            onClick={() => {
              sluit()
              navigate('/apparaten/nieuw')
            }}
          >
            Uitgebreid formulier
          </button>
        )
      }
    >
      {ruimte ? (
        <InRuimte
          ruimte={ruimte}
          apparaten={apparaten.filter((a) => staatIn(a, ruimte)).reverse()}
          metTaak={metTaak}
          onToegevoegd={herlaad}
          onWissel={() => setRuimte(null)}
        />
      ) : (
        <RuimteKiezen apparaten={apparaten} ruimtes={data?.ruimtes ?? []} onKies={setRuimte} />
      )}
    </Sheet>
  )
}

function RuimteKiezen({ apparaten, ruimtes, onKies }) {
  const [eigen, setEigen] = useState('')

  return (
    <div className="rondgang">
      <p className="rondgang__vraag">In welke ruimte sta je?</p>
      <div className="ruimtes">
        {ruimteNamen(ruimtes, apparaten).map((r) => {
          const aantal = apparaten.filter((a) => staatIn(a, r)).length
          return (
            <button key={r} type="button" className="ruimte" onClick={() => onKies(r)}>
              <span className="ruimte__naam">{r}</span>
              <span className="ruimte__aantal cijfers">{aantal || '–'}</span>
            </button>
          )
        })}
      </div>
      <form
        className="rondgang__invoer"
        onSubmit={(e) => {
          e.preventDefault()
          if (eigen.trim()) onKies(eigen.trim())
        }}
      >
        <input
          className="invoer"
          value={eigen}
          onChange={(e) => setEigen(e.target.value)}
          placeholder="Andere ruimte, bijv. Garage"
          aria-label="Andere ruimte"
        />
        <button type="submit" className="btn" disabled={!eigen.trim()}>Kies</button>
      </form>
    </div>
  )
}

function InRuimte({ ruimte, apparaten, metTaak, onToegevoegd, onWissel }) {
  const [naam, setNaam] = useState('')
  const [net, setNet] = useState(null) // net toegevoegd apparaat: eerst het onderhoud kiezen
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const invoer = useRef(null)

  async function toevoegen(e) {
    e.preventDefault()
    if (!naam.trim()) return
    setBezig(true)
    setFout(null)
    try {
      const nieuw = await createAsset({ name: naam.trim(), locations: [ruimte] })
      setNaam('')
      setNet(nieuw)
      onToegevoegd()
    } catch (err) {
      setFout(err.message)
    } finally {
      setBezig(false)
      invoer.current?.focus()
    }
  }

  // Na het kiezen (of "Later") terug naar het invoerveld; autoFocus zet het toetsenbord weer open
  function verder() {
    setNet(null)
    onToegevoegd()
  }

  return (
    <div className="rondgang">
      <div className="rondgang__ruimte">
        <h3>{ruimte}</h3>
        <button type="button" className="btn btn--stil" onClick={onWissel}>
          <ArrowsRightLeftIcon aria-hidden />
          Andere ruimte
        </button>
      </div>

      {net ? (
        <OnderhoudKiezer key={net._id} apparaat={net} onKlaar={verder} onOverslaan={verder} />
      ) : (
      <form className="rondgang__invoer" onSubmit={toevoegen}>
        <input
          ref={invoer}
          className="invoer"
          value={naam}
          onChange={(e) => setNaam(e.target.value)}
          placeholder="Welk apparaat zie je?"
          aria-label="Naam van het apparaat"
          autoFocus
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className="btn btn--primair" disabled={bezig || !naam.trim()}>
          Toevoegen
        </button>
      </form>
      )}
      {fout && <p className="formfout">{fout}</p>}

      {apparaten.length === 0 ? (
        <p className="rondgang__hint">Nog niets in deze ruimte. Na elk apparaat kies je meteen het onderhoud; merk en details vul je later aan.</p>
      ) : (
        <div className="lijst">
          {apparaten.map((a, i) => (
            <div key={a._id} className="rij-wrap" style={{ '--i': Math.min(i, 12) }}>
              <div className="rij-clip">
                <div className="rij">
                  <div className="rij__hoofd">
                    <span className="rij__titel">{a.name}</span>
                  </div>
                  {metTaak.has(a._id) ? (
                    <span className="rij__datum">Heeft taken</span>
                  ) : (
                    <span className="tag tag--info">Onvolledig</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default RondgangSheet
