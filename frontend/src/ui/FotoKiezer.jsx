import { useEffect, useMemo, useRef } from 'react'
import { CameraIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { bestandUrl } from '../api'
import { ACCEPTEER_FOTO } from '../utils/bestanden'
import './FotoKiezer.css'

// Foto's bij een logregel kiezen: kleine voorbeelden met een kruisje, en een knop om er een toe te voegen.
// Bewaren gebeurt pas bij het opslaan van het formulier (zie bewaarLogFotos).
// - bestaand: fileId's die al bij de regel horen (bij bewerken), onBestaand(nieuweLijst)
// - nieuw: gekozen Files, onNieuw(nieuweLijst)
function FotoKiezer({ bestaand = [], onBestaand, nieuw, onNieuw, max = 10 }) {
  const kiezer = useRef(null)
  // Voorbeelden van gekozen foto's: tijdelijke adressen, die we weer opruimen
  const voorbeelden = useMemo(() => nieuw.map((f) => URL.createObjectURL(f)), [nieuw])
  useEffect(() => () => voorbeelden.forEach((url) => URL.revokeObjectURL(url)), [voorbeelden])
  const vol = bestaand.length + nieuw.length >= max

  function kies(e) {
    const gekozen = [...e.target.files].slice(0, max - bestaand.length - nieuw.length)
    e.target.value = '' // dezelfde foto nog een keer kiezen moet ook een change geven
    if (gekozen.length) onNieuw([...nieuw, ...gekozen])
  }

  const fotos = [
    ...bestaand.map((id) => ({ sleutel: id, src: bestandUrl(id), weg: () => onBestaand(bestaand.filter((b) => b !== id)) })),
    ...nieuw.map((f, i) => ({ sleutel: voorbeelden[i], src: voorbeelden[i], weg: () => onNieuw(nieuw.filter((n) => n !== f)) })),
  ]

  return (
    <div className="veld">
      <span className="veld__label">Foto's</span>
      <div className="fotokiezer">
        {fotos.map((foto, i) => (
          <span key={foto.sleutel} className="fotokiezer__foto">
            <img src={foto.src} alt={`Foto ${i + 1}`} />
            <button type="button" className="fotokiezer__weg" aria-label={`Foto ${i + 1} weghalen`} onClick={foto.weg}>
              <XMarkIcon aria-hidden />
            </button>
          </span>
        ))}
        {!vol && (
          <button type="button" className="btn fotokiezer__knop" onClick={() => kiezer.current?.click()}>
            <CameraIcon aria-hidden />
            {fotos.length ? 'Nog een' : 'Foto toevoegen'}
          </button>
        )}
      </div>
      <input ref={kiezer} type="file" accept={ACCEPTEER_FOTO} multiple hidden onChange={kies} />
    </div>
  )
}

export default FotoKiezer
