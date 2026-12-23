import { lazy, Suspense, useState } from 'react'
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  DocumentTextIcon,
  PhotoIcon,
  PlusIcon,
  TagIcon,
  TrashIcon,
} from '@heroicons/react/20/solid'
import { addAssetBestand, bestandUrl, deleteAssetBestand, getBestandPdf, updateAssetBestand } from './api'
import { formatDatum } from '../../utils/datum'
import { ACCEPTEER, isAfbeelding, voorbereiden } from '../../utils/bestanden'
import { BESTAND_SOORTEN } from './bestandregels'
import KeuzeLijst from '../../ui/KeuzeLijst'
import Popmenu from '../../ui/Popmenu'
import Sheet from '../../ui/Sheet'
import VerwijderSheet from '../../ui/VerwijderSheet'
import '../../ui/Formulier.css'
import './ApparaatBestanden.css'

// pdf.js is groot: pas laden als je een PDF opent (zelfde lezer als bij handleidingen)
const PdfLezer = lazy(() => import('../../ui/PdfLezer'))

// De sectie "Bestanden" op de apparaatpagina: typeplaatje, garantiebewijs, aankoopbon, ...
// Een PDF of een foto. Bij "Toevoegen" kies je eerst de soort, dan het bestand.
// Props: apparaat, gearchiveerd, onGewijzigd() (herladen)
function ApparaatBestanden({ apparaat, gearchiveerd, onGewijzigd }) {
  const bestanden = apparaat.files ?? []
  const [soort, setSoort] = useState('other') // voor welke soort de bestandskiezer nu open is
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const [open, setOpen] = useState(null) // bestand dat je bekijkt
  const [weg, setWeg] = useState(null) // bestand dat je wilt verwijderen
  const [soortVan, setSoortVan] = useState(null) // bestand waarvan je de soort wijzigt

  async function doe(actie) {
    setFout(null)
    setBezig(true)
    try {
      await actie()
      onGewijzigd()
    } catch (err) {
      setFout(err.message)
    } finally {
      setBezig(false)
    }
  }

  function kiesSoort(s) {
    setSoort(s)
    // Via het id en niet via een ref: deze functie gaat als onKies mee in de menu-items
    document.getElementById(`bestanden-kiezer-${apparaat._id}`)?.click()
  }

  async function kies(e) {
    const lijst = [...e.target.files] // kopie: de FileList wordt leeg bij value = ''
    e.target.value = ''
    const { bestanden: klaar, fout: teGroot } = await voorbereiden(lijst)
    if (teGroot) return setFout(teGroot)
    doe(async () => {
      for (const bestand of klaar) await addAssetBestand(apparaat._id, bestand, soort)
    })
  }

  return (
    <section className="sectie" aria-labelledby="kop-bestanden">
      <div className="sectie__kop">
        <h2 id="kop-bestanden">
          <span className="sectie__icoon"><PhotoIcon aria-hidden /></span>
          Bestanden
          {bestanden.length > 0 && <span className="groep__aantal cijfers">{bestanden.length}</span>}
        </h2>
        {!gearchiveerd && (
          <Popmenu
            label={bezig ? 'Bewaren…' : 'Bestand toevoegen'}
            knopIcoon={bezig ? ArrowPathIcon : PlusIcon}
            items={Object.entries(BESTAND_SOORTEN).map(([s, label]) => ({ label, onKies: () => kiesSoort(s) }))}
          />
        )}
      </div>
      <input id={`bestanden-kiezer-${apparaat._id}`} type="file" accept={ACCEPTEER} multiple hidden onChange={kies} />

      {bestanden.length === 0 ? (
        <p className="sectie__leeg">
          Foto van het typeplaatje en het garantiebewijs bij elkaar.
          {!gearchiveerd && (
            <span className="bestanden__snel">
              <button type="button" className="link-knop" onClick={() => kiesSoort('typeplate')} disabled={bezig}>Typeplaatje</button>
              <button type="button" className="link-knop" onClick={() => kiesSoort('warranty')} disabled={bezig}>Garantiebewijs</button>
            </span>
          )}
        </p>
      ) : (
        <ul className="bestanden">
          {bestanden.map((b) => {
            const naam = BESTAND_SOORTEN[b.kind] ?? 'Bestand'
            return (
              <li key={b.fileId} className="bestanden__regel">
                <button type="button" className="bestanden__open" onClick={() => setOpen(b)}>
                  {isAfbeelding(b) ? (
                    <img className="bestanden__duim" src={bestandUrl(b.fileId)} alt="" loading="lazy" />
                  ) : (
                    <span className="bestanden__duim bestanden__duim--pdf"><DocumentTextIcon aria-hidden /></span>
                  )}
                  <span className="bestanden__tekst">
                    <strong>{naam}</strong>
                    <span className="zwak-tekst cijfers" title={b.filename}>{formatDatum(b.uploadedAt)} · {b.filename}</span>
                  </span>
                </button>
                <Popmenu
                  label={`Acties voor ${naam} ${b.filename}`}
                  items={[
                    {
                      label: 'Openen in nieuw tabblad',
                      icoon: ArrowTopRightOnSquareIcon,
                      onKies: () => window.open(bestandUrl(b.fileId), '_blank', 'noopener'),
                    },
                    ...(gearchiveerd
                      ? []
                      : [
                          { label: 'Soort wijzigen', icoon: TagIcon, onKies: () => setSoortVan(b) },
                          {
                            label: 'Verwijderen',
                            icoon: TrashIcon,
                            onKies: () => setWeg(b),
                          },
                        ]),
                  ]}
                />
              </li>
            )
          })}
        </ul>
      )}
      {fout && <p className="formfout" role="alert">{fout}</p>}

      {open && !isAfbeelding(open) && (
        <Suspense fallback={null}>
          <PdfLezer
            bron={{ sleutel: `bestand-${open.fileId}`, laad: () => getBestandPdf(open.fileId) }}
            titel={BESTAND_SOORTEN[open.kind] ?? open.filename}
            onSluit={() => setOpen(null)}
          />
        </Suspense>
      )}
      {open && isAfbeelding(open) && (
        <Sheet titel={BESTAND_SOORTEN[open.kind] ?? open.filename} onSluit={() => setOpen(null)} vol focusVeld={false}>
          <img className="bestanden__groot" src={bestandUrl(open.fileId)} alt={open.filename} />
        </Sheet>
      )}
      {weg && (
        <VerwijderSheet
          titel="Bestand verwijderen?"
          actie={() => deleteAssetBestand(apparaat._id, weg.fileId)}
          onVerwijderd={onGewijzigd}
          onSluit={() => setWeg(null)}
        >
          <strong>{BESTAND_SOORTEN[weg.kind] ?? 'Bestand'}</strong> ({weg.filename}) verdwijnt definitief.
        </VerwijderSheet>
      )}
      {soortVan && (
        <Sheet titel="Soort wijzigen" onSluit={() => setSoortVan(null)}>
          {({ sluit }) => (
            <KeuzeLijst
              label="Soort bestand"
              opties={Object.entries(BESTAND_SOORTEN).map(([s, label]) => ({
                label,
                gekozen: soortVan.kind === s,
                onKies: () => {
                  if (s !== soortVan.kind) doe(() => updateAssetBestand(apparaat._id, soortVan.fileId, s))
                  sluit()
                },
              }))}
            />
          )}
        </Sheet>
      )}
    </section>
  )
}

export default ApparaatBestanden
