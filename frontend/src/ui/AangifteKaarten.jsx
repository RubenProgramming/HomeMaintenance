import { DocumentDuplicateIcon } from '@heroicons/react/20/solid'
import { euro, naarInvoer } from '../utils/geld'
import { BOX3_TYPES, box3Type } from '../utils/belasting'
import './AangifteKaarten.css'

// De getallen zoals je ze in de aangifte overneemt: box 3 (bezit en schulden op 1 januari)
// en giften. Geen berekening van wat je betaalt of terugkrijgt; drempels en tarieven rekent
// de aangifte zelf uit.

// Tik op een bedrag: het getal (zonder € en punten) staat op het klembord
function Kopieer({ centen, wat, toon }) {
  if (centen == null) return <span className="aangifte__bedrag zwak-tekst">nog invullen</span>
  async function kopieer() {
    try {
      await navigator.clipboard.writeText(naarInvoer(centen))
      toon({ tekst: `${wat} gekopieerd` })
    } catch {
      toon({ tekst: 'Kopiëren lukte niet' })
    }
  }
  return (
    <button type="button" className="aangifte__bedrag cijfers" onClick={kopieer} aria-label={`${euro(centen)} kopiëren (${wat})`}>
      {euro(centen)}
      <DocumentDuplicateIcon aria-hidden />
    </button>
  )
}

export function Box3Kaart({ box3, jaar, onOpen, toon }) {
  const regels = [
    ...box3.types.map((t) => ({
      label: BOX3_TYPES[t.type].meervoud,
      aantal: t.posten.length,
      centen: t.totaal,
      schuld: t.type === 'debt',
    })),
    box3.dividendTaxNl > 0 && { label: 'Ingehouden dividendbelasting', centen: box3.dividendTaxNl },
    box3.foreignTax > 0 && { label: 'Buitenlandse bronbelasting', centen: box3.foreignTax },
  ].filter(Boolean)
  const posten = box3.types.flatMap((t) => t.posten)
  return (
    <section className="aangifte" aria-labelledby="kop-box3">
      <div className="aangifte__kop">
        <h2 id="kop-box3">Box 3 · stand op 1 januari {jaar}</h2>
        <span>Zo vul je het in bij de aangifte. Tik op een bedrag om het te kopiëren.</span>
      </div>
      <ul className="aangifte__regels">
        {regels.map((r) => (
          <li key={r.label}>
            <span>
              {r.label}
              {r.aantal != null && <small> · {r.aantal}</small>}
              {r.schuld && <small> · telt af</small>}
            </span>
            <Kopieer centen={r.centen} wat={r.label} toon={toon} />
          </li>
        ))}
      </ul>
      {box3.zonderBedrag > 0 && (
        <p className="aangifte__let-op">
          Bij {box3.zonderBedrag} {box3.zonderBedrag === 1 ? 'post' : 'posten'} staat de stand op 1 januari nog niet ingevuld.
        </p>
      )}
      <details className="aangifte__details">
        <summary>Per rekening</summary>
        <ul className="aangifte__regels">
          {posten.map((p) => {
            const type = box3Type(p)
            return (
              <li key={p._id}>
                <button type="button" className="aangifte__naam" onClick={() => onOpen(p._id)}>
                  {p.title}
                  <small>{[BOX3_TYPES[type].label, p.counterparty, p.box3?.accountNumber].filter(Boolean).join(' · ')}</small>
                </button>
                <Kopieer centen={p.amount} wat={p.title} toon={toon} />
              </li>
            )
          })}
        </ul>
      </details>
    </section>
  )
}

export function GiftenKaart({ giften, jaar, onOpen, toon }) {
  const { gewoon, periodiek, geenAnbi, zonderAkte } = giften
  return (
    <section className="aangifte" aria-labelledby="kop-giften">
      <div className="aangifte__kop">
        <h2 id="kop-giften">Giften {jaar}</h2>
        <span>Alleen giften aan een ANBI.</span>
      </div>
      <ul className="aangifte__regels">
        {gewoon.aantal > 0 && (
          <li>
            <span>Gewone giften<small> · {gewoon.aantal}</small></span>
            <Kopieer centen={gewoon.totaal} wat="Gewone giften" toon={toon} />
          </li>
        )}
        {periodiek.aantal > 0 && (
          <li>
            <span>Periodieke giften<small> · {periodiek.aantal}</small></span>
            <Kopieer centen={periodiek.totaal} wat="Periodieke giften" toon={toon} />
          </li>
        )}
      </ul>
      {gewoon.aantal > 0 && (
        <p className="aangifte__uitleg">
          Voor gewone giften geldt een drempel (1% van je inkomen, minstens € 60); die rekent de aangifte zelf uit.
          {periodiek.aantal > 0 && ' Periodieke giften tellen zonder drempel.'}
        </p>
      )}
      {[
        [geenAnbi, 'Geen ANBI, telt niet mee'],
        [zonderAkte, 'Periodiek, transactienummer ontbreekt'],
      ].map(([lijst, tekst]) =>
        lijst.length > 0 ? (
          <p key={tekst} className="aangifte__let-op">
            {tekst}:{' '}
            {lijst.map((p, i) => (
              <span key={p._id}>
                {i > 0 && ', '}
                <button type="button" className="aangifte__link" onClick={() => onOpen(p._id)}>{p.title}</button>
              </span>
            ))}
          </p>
        ) : null,
      )}
    </section>
  )
}
