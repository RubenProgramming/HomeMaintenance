import { DocumentDuplicateIcon } from '@heroicons/react/20/solid'
import { euro, naarInvoer } from '../utils/geld'
import { BOX3_TYPES, ZZP_VORM } from '../utils/belasting'
import Info from './Info'
import './AangifteKaarten.css'

// De getallen zoals je ze in de aangifte overneemt: inkomen (loon en eigen onderneming),
// box 3 (bezit en schulden op 1 januari) en giften. Geen berekening van wat je betaalt of terugkrijgt; drempels en tarieven rekent
// de aangifte zelf uit.

// Tik op een bedrag: het getal (zonder € en punten) staat op het klembord
function Kopieer({ centen, wat, toon }) {
  if (centen == null) return <span className="aangifte__bedrag zwak-tekst" aria-label="Nog niet ingevuld">–</span>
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

export function Box3Kaart({ box3, jaar, toon }) {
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
  return (
    <section className="aangifte" aria-labelledby="kop-box3">
      <div className="aangifte__kop">
        <h2 id="kop-box3">
          Box 3 · 1 januari {jaar}
          <Info>De stand op 1 januari, zoals je hem in de aangifte invult. Tik op een bedrag om het te kopiëren.</Info>
        </h2>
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
    </section>
  )
}

export function GiftenKaart({ giften, jaar, onOpen, toon }) {
  const { gewoon, periodiek, geenAnbi, zonderAkte } = giften
  return (
    <section className="aangifte" aria-labelledby="kop-giften">
      <div className="aangifte__kop">
        <h2 id="kop-giften">
          Giften {jaar}
          <Info>
            Alleen giften aan een ANBI tellen. Voor gewone giften geldt een drempel (1% van je inkomen, minstens € 60), die de aangifte
            zelf aftrekt. Periodieke giften tellen zonder drempel.
          </Info>
        </h2>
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

export function InkomenKaart({ inkomen, jaar, onOpen, toon }) {
  const { loon, zzp } = inkomen
  return (
    <section className="aangifte" aria-labelledby="kop-inkomen">
      <div className="aangifte__kop">
        <h2 id="kop-inkomen">
          Inkomen {jaar}
          <Info>
            Loon staat meestal al in de aangifte: controleer het met het fiscaal loon van je jaaropgave. Bij een eigen onderneming vul je
            omzet en kosten zonder btw in. Tik op een bedrag om het te kopiëren.
          </Info>
        </h2>
      </div>
      {loon.posten.length > 0 && (
        <ul className="aangifte__regels">
          {loon.posten.map((p) => (
            <li key={p._id}>
              <button type="button" className="aangifte__naam" onClick={() => onOpen(p._id)}>
                {p.counterparty || p.title}
                {p.wage?.wageTax != null && <small>loonheffing {euro(p.wage.wageTax)}</small>}
              </button>
              <Kopieer centen={p.amount} wat={`Loon ${p.counterparty || p.title}`} toon={toon} />
            </li>
          ))}
          {loon.posten.length > 1 && (
            <li>
              <span>Ingehouden loonheffing<small> · samen</small></span>
              <Kopieer centen={loon.loonheffing} wat="Loonheffing" toon={toon} />
            </li>
          )}
        </ul>
      )}
      {loon.kortingVaker && (
        <p className="aangifte__let-op">
          Loonheffingskorting bij meer dan één werkgever: reken op bijbetalen.
        </p>
      )}
      {zzp.map(({ post, omzet, kosten, winst }) => (
        <div key={post._id} className="aangifte__blok">
          <button type="button" className="aangifte__naam" onClick={() => onOpen(post._id)}>
            {post.counterparty || post.title}
            <small>{ZZP_VORM[post.business?.form ?? 'other'].label}</small>
          </button>
          <ul className="aangifte__regels">
            <li>
              <span>Omzet</span>
              <Kopieer centen={omzet} wat="Omzet" toon={toon} />
            </li>
            <li>
              <span>Kosten</span>
              <Kopieer centen={kosten} wat="Kosten" toon={toon} />
            </li>
            <li>
              <span>{winst != null && winst < 0 ? 'Verlies' : 'Winst'}</span>
              <Kopieer centen={winst == null ? null : Math.abs(winst)} wat={winst != null && winst < 0 ? 'Verlies' : 'Winst'} toon={toon} />
            </li>
          </ul>
        </div>
      ))}
    </section>
  )
}
