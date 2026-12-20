import { useEffect, useRef, useState } from 'react'
import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from '@heroicons/react/20/solid'
import * as pdfjs from 'pdfjs-dist'
import werker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { getHandleidingPdf } from '../api'
import Sheet from './Sheet'
import './HandleidingLezer.css'

pdfjs.GlobalWorkerOptions.workerSrc = werker

const ZOOM = [1, 1.5, 2, 3]
const TAAL = { nl: 'Nederlands deel', en: 'Engels deel' }

// De handleiding lezen in de app, ook op je telefoon (daar kan de browser zelf vaak geen PDF tonen).
// pdf.js tekent alleen de pagina's die in beeld (bijna) komen, zodat ook 200 pagina's vlot gaan.
// Props: assetId, pagina (waar beginnen), handleiding (apparaat.manual, voor de knop naar het eigen
// taaldeel; optioneel), onSluit.
// Ook voor andere PDF's (bijv. de polis bij een contract): bron = { sleutel, laad: () => ArrayBuffer }, titel.
function HandleidingLezer({ assetId, bron, titel = 'Handleiding', pagina = 1, handleiding, onSluit }) {
  const [pdf, setPdf] = useState(null)
  const [maten, setMaten] = useState([]) // verhouding hoogte/breedte per pagina
  const [fout, setFout] = useState(null)
  const [zoom, setZoom] = useState(0)
  const [huidig, setHuidig] = useState(pagina)
  const lijst = useRef(null)

  useEffect(() => {
    let weg = false
    let taak
    ;(bron ? bron.laad() : getHandleidingPdf(assetId))
      .then((data) => {
        taak = pdfjs.getDocument({ data })
        return taak.promise
      })
      .then(async (doc) => {
        // Maten van alle pagina's vooraf: dan klopt de scrollhoogte meteen en kun je direct naar een pagina
        const paginas = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)))
        const verhoudingen = paginas.map((p) => {
          const v = p.getViewport({ scale: 1 })
          return v.height / v.width
        })
        if (weg) return
        setMaten(verhoudingen)
        setPdf(doc)
      })
      .catch((err) => !weg && setFout(err.message || 'Kon het document niet openen'))
    return () => {
      weg = true
      taak?.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bron.laad is elke keer een nieuwe functie; de sleutel zegt of het een ander document is
  }, [assetId, bron?.sleutel])

  // Na het laden meteen naar de gevraagde pagina
  useEffect(() => {
    if (pdf) naar(pagina, 'instant')
  }, [pdf]) // eslint-disable-line react-hooks/exhaustive-deps

  function naar(nummer, gedrag = 'smooth') {
    const doel = lijst.current?.querySelector(`[data-pagina="${nummer}"]`)
    doel?.scrollIntoView({ behavior: gedrag, block: 'start' })
  }

  // Welke pagina is nu in beeld? (voor de teller)
  useEffect(() => {
    if (!pdf) return
    const kijker = new IntersectionObserver(
      (items) => {
        const zichtbaar = items.filter((i) => i.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)
        if (zichtbaar[0]) setHuidig(Number(zichtbaar[0].target.dataset.pagina))
      },
      { root: lijst.current?.closest('.sheet__inhoud'), threshold: [0.3, 0.6] },
    )
    lijst.current?.querySelectorAll('[data-pagina]').forEach((el) => kijker.observe(el))
    return () => kijker.disconnect()
  }, [pdf, zoom])

  function zoomNaar(nieuw) {
    const bij = huidig
    setZoom(nieuw)
    requestAnimationFrame(() => naar(bij, 'instant'))
  }

  const eigenDeel = handleiding?.language && handleiding.firstPage > 1

  return (
    <Sheet titel={titel} vol breed focusVeld={false} onSluit={onSluit}>
      <div className="lezer">
        <div className="lezer__balk">
          <span className="lezer__teller cijfers" aria-live="polite">
            {pdf ? `${huidig} / ${pdf.numPages}` : ' '}
          </span>
          {eigenDeel && pdf && (
            <button type="button" className="btn btn--stil" onClick={() => naar(handleiding.firstPage)}>
              {TAAL[handleiding.language]}
            </button>
          )}
          <span className="lezer__zoom">
            <button type="button" className="btn btn--stil" aria-label="Kleiner" disabled={zoom === 0} onClick={() => zoomNaar(zoom - 1)}>
              <MagnifyingGlassMinusIcon aria-hidden />
            </button>
            <button type="button" className="btn btn--stil" aria-label="Groter" disabled={zoom === ZOOM.length - 1} onClick={() => zoomNaar(zoom + 1)}>
              <MagnifyingGlassPlusIcon aria-hidden />
            </button>
          </span>
        </div>

        {fout && <p className="formfout">{fout}</p>}
        {!pdf && !fout && <p className="lezer__laden">Handleiding openen…</p>}

        {/* Ingezoomd: zijwaarts schuiven binnen dit venster */}
        <div className="lezer__venster">
          <div ref={lijst} className="lezer__paginas" style={{ '--zoom': ZOOM[zoom] }}>
            {pdf &&
              maten.map((verhouding, i) => (
                <Pagina key={i} pdf={pdf} nummer={i + 1} verhouding={verhouding} zoom={ZOOM[zoom]} />
              ))}
          </div>
        </div>
      </div>
    </Sheet>
  )
}

// Eén pagina. Tekenen pas als hij in de buurt van het beeld komt; daarna blijft hij staan.
function Pagina({ pdf, nummer, verhouding, zoom }) {
  const vak = useRef(null)
  const doek = useRef(null)
  const [inBeeld, setInBeeld] = useState(false)

  useEffect(() => {
    const kijker = new IntersectionObserver(([item]) => item.isIntersecting && setInBeeld(true), {
      root: vak.current?.closest('.sheet__inhoud'),
      rootMargin: '150% 0px',
    })
    kijker.observe(vak.current)
    return () => kijker.disconnect()
  }, [])

  useEffect(() => {
    if (!inBeeld) return
    let taak
    let weg = false
    pdf.getPage(nummer).then((pagina) => {
      if (weg) return
      const breedte = vak.current.clientWidth
      const basis = pagina.getViewport({ scale: 1 })
      // Scherp op telefoons met een hoge pixeldichtheid, maar niet onnodig groot
      const scherpte = Math.min(window.devicePixelRatio || 1, 2)
      const viewport = pagina.getViewport({ scale: (breedte / basis.width) * scherpte })
      const canvas = doek.current
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      taak = pagina.render({ canvas, viewport })
      taak.promise.catch(() => {}) // afgebroken bij zoomen of sluiten: geen probleem
    })
    return () => {
      weg = true
      taak?.cancel()
    }
  }, [inBeeld, pdf, nummer, zoom])

  return (
    <div ref={vak} className="lezer__pagina" data-pagina={nummer} style={{ aspectRatio: `1 / ${verhouding}` }}>
      <canvas ref={doek} aria-label={`Pagina ${nummer}`} />
    </div>
  )
}

export default HandleidingLezer
