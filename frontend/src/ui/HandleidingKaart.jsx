import { lazy, Suspense, useState } from 'react'
import { ArrowPathIcon, BookOpenIcon, PlusIcon, SparklesIcon, TrashIcon } from '@heroicons/react/20/solid'
import { deleteHandleiding } from '../api'
import Popmenu from './Popmenu'
import Sheet from './Sheet'
import HandleidingToevoegenSheet from './HandleidingToevoegenSheet'
import HandleidingVoorstellenSheet from './HandleidingVoorstellenSheet'
import './HandleidingKaart.css'

// pdf.js is groot: pas laden als je de handleiding echt opent
const HandleidingLezer = lazy(() => import('./HandleidingLezer'))

const TAAL = { nl: 'Nederlands', en: 'Engels' }

// De handleiding van een apparaat, bovenaan de apparaatpagina:
// - nog geen: toevoegen (PDF of link), met de belofte wat je ervoor terugkrijgt
// - wel: lezen, en Claude onderhoud, merk, model en specificaties laten voorstellen
// Props: apparaat, taken (van dit apparaat), gearchiveerd, onGewijzigd()
function HandleidingKaart({ apparaat, taken, gearchiveerd, onGewijzigd }) {
  const [open, setOpen] = useState(null) // 'toevoegen' | 'voorstellen' | 'verwijderen'
  const [lezen, setLezen] = useState(null) // paginanummer: de lezer ligt over de rest heen
  const handleiding = apparaat.manual

  if (!handleiding) {
    if (gearchiveerd) return null
    return (
      <>
        <button type="button" className="handleiding handleiding--nieuw" onClick={() => setOpen('toevoegen')}>
          <span className="handleiding__icoon"><PlusIcon aria-hidden /></span>
          <span className="handleiding__tekst">
            <strong>Handleiding toevoegen</strong>
            <span>Lees hem in de app, en laat onderhoud, merk en specificaties eruit halen.</span>
          </span>
        </button>
        {open === 'toevoegen' && (
          <HandleidingToevoegenSheet
            apparaat={apparaat}
            onToegevoegd={() => {
              onGewijzigd()
              setOpen('voorstellen')
            }}
            onSluit={() => setOpen((o) => (o === 'toevoegen' ? null : o))}
          />
        )}
      </>
    )
  }

  const deel = handleiding.scanned
    ? 'gescand'
    : handleiding.language
      ? `${TAAL[handleiding.language]}, p. ${handleiding.firstPage}–${handleiding.lastPage}`
      : 'geen Nederlands of Engels gevonden'

  return (
    <>
      <div className="handleiding">
        <button type="button" className="handleiding__open" onClick={() => setLezen(handleiding.firstPage)}>
          <span className="handleiding__icoon"><BookOpenIcon aria-hidden /></span>
          <span className="handleiding__tekst">
            <strong>Handleiding</strong>
            <span className="cijfers">{handleiding.pages} pagina's · {deel}</span>
          </span>
        </button>
        {!gearchiveerd && (
          <>
            <button type="button" className="btn handleiding__ai" onClick={() => setOpen('voorstellen')}>
              <SparklesIcon aria-hidden />
              <span>Onderhoud voorstellen</span>
            </button>
            <Popmenu
              label="Meer acties voor de handleiding"
              items={[
                { label: 'Lezen', icoon: BookOpenIcon, onKies: () => setLezen(handleiding.firstPage) },
                { label: 'Andere handleiding', icoon: ArrowPathIcon, onKies: () => setOpen('toevoegen') },
                { label: 'Verwijderen', icoon: TrashIcon, onKies: () => setOpen('verwijderen') },
              ]}
            />
          </>
        )}
      </div>

      {open === 'toevoegen' && (
        <HandleidingToevoegenSheet
          apparaat={apparaat}
          onToegevoegd={() => {
            onGewijzigd()
            setOpen('voorstellen')
          }}
          onSluit={() => setOpen((o) => (o === 'toevoegen' ? null : o))}
        />
      )}
      {open === 'voorstellen' && (
        <HandleidingVoorstellenSheet
          apparaat={apparaat}
          taken={taken}
          onLees={setLezen}
          onOpgeslagen={onGewijzigd}
          onSluit={() => setOpen(null)}
        />
      )}
      {lezen && (
        <Suspense fallback={null}>
          <HandleidingLezer
            assetId={apparaat._id}
            pagina={lezen}
            handleiding={handleiding}
            onSluit={() => setLezen(null)}
          />
        </Suspense>
      )}
      {open === 'verwijderen' && (
        <VerwijderenSheet apparaat={apparaat} onVerwijderd={onGewijzigd} onSluit={() => setOpen(null)} />
      )}
    </>
  )
}

function VerwijderenSheet({ apparaat, onVerwijderd, onSluit }) {
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  async function verwijder(sluit) {
    setBezig(true)
    try {
      await deleteHandleiding(apparaat._id)
      onVerwijderd()
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel="Handleiding verwijderen?"
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="button" className="btn btn--gevaar" onClick={() => verwijder(sluit)} disabled={bezig}>
            {bezig ? 'Verwijderen…' : 'Verwijderen'}
          </button>
        </>
      )}
    >
      <p>
        De PDF bij <strong>{apparaat.name}</strong> verdwijnt definitief. Je taken blijven staan, maar verwijzen dan niet
        meer naar een pagina.
      </p>
      {fout && <p className="formfout">{fout}</p>}
    </Sheet>
  )
}

export default HandleidingKaart
