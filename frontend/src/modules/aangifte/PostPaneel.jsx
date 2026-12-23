import { lazy, Suspense, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  DocumentArrowUpIcon,
  DocumentTextIcon,
  NoSymbolIcon,
  PencilSquareIcon,
  PhotoIcon,
  SparklesIcon,
  TrashIcon,
} from '@heroicons/react/20/solid'
import { addPostDocument, deletePost, deletePostDocument, getPostDocumentPdf, leesPostDocument, postDocumentUrl, updatePost } from './api'
import { formatDatum } from '../../utils/datum'
import { euro } from '../../utils/geld'
import { ACCEPTEER, AKTE, BELASTING_SOORTEN, BOX3_TYPES, BOX3_VELDEN, INKOMEN_TYPES, loonVerschil, STATUS, ZZP_VORM, box3Label, box3Type, inkomenType, isAfbeelding, voorbereiden, zzpStukken, zzpWinst } from './regels'
import { GrootBedrag } from '../../ui/FinTegel'
import Sheet from '../../ui/Sheet'
import VerwijderSheet from '../../ui/VerwijderSheet'
import Popmenu from '../../ui/Popmenu'
import '../../ui/ContractPaneel.css'
import './Posten.css'
import '../../ui/ContractSheet.css' // polis__bezig

// pdf.js is groot: pas laden als je een PDF opent (zelfde lezer als bij handleidingen)
const PdfLezer = lazy(() => import('../../ui/PdfLezer'))

// Wat je ziet als je op een post tikt: bedrag, status, de documenten en wat je ermee kunt.
// Props: post, onBewerk(voorinvulling?), onGewijzigd(tekst?), onSluit
function PostPaneel({ post, onBewerk, onGewijzigd, onSluit }) {
  const [weg, setWeg] = useState(null) // wat je wilt verwijderen (zie VerwijderSheet)
  const [fout, setFout] = useState(null)
  const [uploaden, setUploaden] = useState(false)
  const [leest, setLeest] = useState(null) // fileId dat Claude nu leest
  const [open, setOpen] = useState(null) // document dat je bekijkt
  const kiezer = useRef(null)
  const soort = BELASTING_SOORTEN[post.kind]

  async function doe(actie, tekst) {
    setFout(null)
    try {
      await actie()
      onGewijzigd(tekst)
    } catch (err) {
      setFout(err.message)
    }
  }

  // Claude leest het document; daarna opent het formulier met bedrag en datum ingevuld
  async function uitlezen(d) {
    setFout(null)
    setLeest(d.fileId)
    try {
      const gelezen = await leesPostDocument(post._id, d.fileId)
      onBewerk({ gelezen, bron: d.filename })
    } catch (err) {
      setFout(err.message)
    }
    setLeest(null)
  }

  async function kiesBestanden(e) {
    const { bestanden: gekozen, fout: f } = await voorbereiden(e.target.files)
    e.target.value = ''
    if (f) return setFout(f)
    if (gekozen.length === 0) return
    setUploaden(true)
    await doe(async () => {
      for (const f of gekozen) await addPostDocument(post._id, f)
    }, gekozen.length === 1 ? 'Document bewaard' : `${gekozen.length} documenten bewaard`)
    setUploaden(false)
  }

  const type = post.kind === 'bank' ? box3Type(post) : null
  const gift = post.kind === 'gift' ? (post.gift ?? {}) : null
  const inkomen = post.kind === 'income' ? inkomenType(post) : null
  const loon = inkomen === 'salary' ? (post.wage ?? {}) : null
  const zzp = inkomen === 'business' ? (post.business ?? {}) : null
  const winst = zzp ? zzpWinst(zzp) : null
  const ontbreekt = zzp ? zzpStukken(zzp).filter((s) => !(zzp.received ?? []).includes(s.id)) : []
  const akte = gift && post.periodic
    ? [AKTE[gift.deed], gift.deedNumber && `nr. ${gift.deedNumber}`].filter(Boolean).join(', ') || 'Periodieke gift'
    : null
  const looptijd = gift?.deedStart || gift?.deedYears
    ? [gift.deedStart && `vanaf ${formatDatum(gift.deedStart)}`, gift.deedYears && `${gift.deedYears} jaar`].filter(Boolean).join(', ')
    : null
  const gegevens = [
    ['Onderdeel', soort.label],
    // Nog niet binnen of niet nodig staat al in de melding bovenaan
    ['Status', post.status === 'received' && STATUS[post.status]],
    ['Type', type ? BOX3_TYPES[type].label : inkomen && INKOMEN_TYPES[inkomen].label],
    ['Van', post.counterparty],
    [type === 'debt' ? 'Kenmerk' : 'Rekening', post.box3?.accountNumber],
    ...(type
      ? BOX3_VELDEN.filter((v) => v.types.includes(type) && post.box3?.[v.veld] != null).map((v) => [box3Label(v, type), euro(post.box3[v.veld])])
      : []),
    ['Ingehouden loonheffing', loon?.wageTax != null && euro(loon.wageTax)],
    ['Arbeidskorting', loon?.laborCredit != null && euro(loon.laborCredit)],
    ['Loonheffingskorting', loon && { true: 'Toegepast', false: 'Niet toegepast' }[loon.taxCredit]],
    ['Omzet', zzp?.revenue != null && `${euro(zzp.revenue)} zonder btw`],
    ['Kosten', zzp?.costs != null && `${euro(zzp.costs)} zonder btw`],
    ['Opgeven als', zzp && ZZP_VORM[zzp.form ?? 'other'].label],
    ['KvK-nummer', zzp?.kvk],
    ['Btw', zzp && (zzp.kor ? 'Kleineondernemersregeling (KOR)' : 'Btw-aangifte per kwartaal')],
    ['ANBI', gift && (gift.anbi === false ? 'Nee, telt niet mee' : gift.anbi ? 'Ja' : null)],
    ['RSIN', gift?.rsin],
    ['Periodiek', akte],
    ['Looptijd', post.periodic ? looptijd : null],
    ['Datum', post.date && formatDatum(post.date)],
    ['Elk jaar', post.recurring ? 'Ja, staat volgend jaar weer klaar' : null],
    ['Notities', post.notes],
  ].filter(([, waarde]) => waarde)

  const bedrag = zzp ? winst : post.amount
  const wat = zzp
    ? `${winst < 0 ? 'verlies' : 'winst'} in ${post.year}`
    : type
      ? `${BOX3_TYPES[type].bedrag.toLowerCase()} ${post.year}`
      : loon
        ? `fiscaal loon in ${post.year}`
        : `in ${post.year}`
  const melding = watNogMoet({ post, ontbreekt })

  return (
    <>
      <Sheet titel={post.title} onSluit={onSluit} focusVeld={false}>
        {({ sluit }) => (
          <div className="contract">
            <div>
              <GrootBedrag bedrag={bedrag == null ? '–' : euro(Math.abs(bedrag))}>
                {wat}{bedrag == null && ', nog niet ingevuld'}
              </GrootBedrag>
              <Herkomst post={post} onBerekend={() => doe(() => updatePost(post._id, { amount: null }), 'Weer het berekende bedrag')} />
            </div>

            {melding && <p className={`contract__let-op contract__let-op--${melding.toon}`}>{melding.tekst}</p>}

            <dl className="contract__gegevens">
              {gegevens.map(([label, waarde]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{waarde}</dd>
                </div>
              ))}
            </dl>

            <section aria-labelledby="kop-documenten">
              <div className="contract__kop">
                <h3 id="kop-documenten">Documenten</h3>
                <button type="button" className="btn btn--stil" onClick={() => kiezer.current?.click()} disabled={uploaden}>
                  <DocumentArrowUpIcon aria-hidden />
                  {uploaden ? 'Bewaren…' : 'Toevoegen'}
                </button>
              </div>
              <input ref={kiezer} type="file" accept={ACCEPTEER} multiple hidden onChange={kiesBestanden} />
              {post.documents.length === 0 ? (
                <p className="zwak-tekst post__geen">{soort.hint} Een PDF of een foto kan allebei.</p>
              ) : (
                <ul className="post__documenten">
                  {post.documents.map((d) => {
                    const Icoon = isAfbeelding(d) ? PhotoIcon : DocumentTextIcon
                    return (
                      <li key={d.fileId} className="contract__document">
                        <button type="button" className="contract__document-naam" onClick={() => setOpen(d)}>
                          {leest === d.fileId ? <SparklesIcon aria-hidden className="polis__bezig" /> : <Icoon aria-hidden />}
                          <span>
                            <strong>{leest === d.fileId ? 'Claude leest…' : d.filename}</strong>
                            <span className="zwak-tekst cijfers">
                              {d.pages ? `${d.pages} ${d.pages === 1 ? 'pagina' : "pagina's"} · ` : isAfbeelding(d) ? 'foto · ' : ''}
                              {formatDatum(d.uploadedAt)}
                            </span>
                          </span>
                        </button>
                        <Popmenu
                          label={`Acties voor ${d.filename}`}
                          items={[
                            { label: 'Gegevens uitlezen', icoon: SparklesIcon, onKies: () => uitlezen(d) },
                            {
                              label: 'Openen in nieuw tabblad',
                              icoon: ArrowTopRightOnSquareIcon,
                              onKies: () => window.open(postDocumentUrl(post._id, d.fileId), '_blank', 'noopener'),
                            },
                            {
                              label: 'Verwijderen',
                              icoon: TrashIcon,
                              onKies: () => setWeg({ document: d }),
                            },
                          ]}
                        />
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {fout && <p className="formfout" role="alert">{fout}</p>}

            <div className="contract__acties">
              <button type="button" className="btn" onClick={() => onBewerk()}>
                <PencilSquareIcon aria-hidden />
                Bewerken
              </button>
              {post.status === 'expected' && (
                <button type="button" className="btn btn--stil" onClick={() => doe(() => updatePost(post._id, { status: 'skipped' }), 'Dit jaar niet nodig')}>
                  <NoSymbolIcon aria-hidden />
                  Dit jaar niet nodig
                </button>
              )}
              {post.status === 'skipped' && (
                <button type="button" className="btn btn--stil" onClick={() => doe(() => updatePost(post._id, { status: 'expected' }), 'Weer verwacht')}>
                  <ArrowPathIcon aria-hidden />
                  Toch nodig
                </button>
              )}
              <button
                type="button"
                className="btn btn--weg"
                onClick={() => setWeg({ post })}
              >
                <TrashIcon aria-hidden />
                Verwijderen
              </button>
            </div>
            {weg?.document && (
              <VerwijderSheet
                titel="Document verwijderen?"
                actie={() => deletePostDocument(post._id, weg.document.fileId)}
                onVerwijderd={() => onGewijzigd('Document verwijderd')}
                onSluit={() => setWeg(null)}
              >
                <strong>{weg.document.filename}</strong> verdwijnt definitief.
              </VerwijderSheet>
            )}
            {weg?.post && (
              <VerwijderSheet
                titel="Post verwijderen?"
                actie={() => deletePost(post._id)}
                onVerwijderd={() => {
                  sluit()
                  onGewijzigd(`${post.title} verwijderd`)
                }}
                onSluit={() => setWeg(null)}
                tip={nietTerug(post)}
              >
                <strong>{post.title}</strong> verdwijnt definitief
                {post.documents.length > 0 && `, met ${post.documents.length === 1 ? 'het document' : `${post.documents.length} documenten`}`}.
              </VerwijderSheet>
            )}
          </div>
        )}
      </Sheet>

      {open && !isAfbeelding(open) && (
        <Suspense fallback={null}>
          <PdfLezer
            bron={{ sleutel: `post-${open.fileId}`, laad: () => getPostDocumentPdf(post._id, open.fileId) }}
            titel={open.filename}
            onSluit={() => setOpen(null)}
          />
        </Suspense>
      )}
      {open && isAfbeelding(open) && (
        <Sheet titel={open.filename} onSluit={() => setOpen(null)} vol focusVeld={false}>
          <img className="post__foto" src={postDocumentUrl(post._id, open.fileId)} alt={open.filename} />
        </Sheet>
      )}
    </>
  )
}

// Wat verwijderen betekent voor later: posten die anders vanzelf terugkomen, blijven weg
function nietTerug(post) {
  if (post.linked) return 'Het contract telt dan niet meer mee voor de belasting.'
  if (post.jobId || post.businessId) return 'Dit jaar komt hij niet meer terug.'
  if (post.sourceId) return 'Hij komt ook volgend jaar niet meer terug.'
  return null
}

// Eén melding bovenaan: wat het belangrijkste is om nu te weten of te doen. Nooit meer dan één tegelijk.
function watNogMoet({ post, ontbreekt }) {
  const gift = post.kind === 'gift' ? (post.gift ?? {}) : null
  if (post.status === 'skipped') return { toon: 'stil', tekst: 'Dit jaar niet nodig. Telt niet mee in je lijst.' }
  if (gift?.anbi === false) return { toon: 'amber', tekst: 'Geen ANBI: deze gift telt niet mee voor de aftrek.' }
  const verschil = post.amount == null ? null : loonVerschil(post)
  if (verschil) {
    return {
      toon: 'amber',
      tekst: (
        <>
          Dit is {euro(Math.abs(verschil), { rond: true })} {verschil > 0 ? 'hoger' : 'lager'} dan verwacht ({euro(post.expectedAmount, { rond: true })}).
          Voor de aangifte telt de jaaropgave. Controleer bij <Link to={`/financien/inkomen?jaar=${post.year}`}>Inkomen</Link> of je bonussen, pensioenpremie en ingangsdatums kloppen.
        </>
      ),
    }
  }
  if (ontbreekt.length > 0) return { toon: 'amber', tekst: <><strong>Nog nodig:</strong> {ontbreekt.map((s) => s.label.toLowerCase()).join(', ')}.</> }
  if (post.status === 'expected') return { toon: 'amber', tekst: <><strong>Nog niet binnen.</strong> Voeg het document toe zodra je het hebt.</> }
  if (gift && post.periodic && !gift.deedNumber) {
    return { toon: 'amber', tekst: <><strong>Nog nodig:</strong> het transactienummer van de akte. Vul het in via Bewerken.</> }
  }
  return null
}

// Waar het bedrag vandaan komt, als gewone regel eronder: uitleg, geen melding.
// onBerekend: terug naar het bedrag dat de app zelf uitrekent (bij een contract uit Vaste lasten)
function Herkomst({ post, onBerekend }) {
  let tekst = null
  if (post.calculatedBusiness) {
    const inkomen = <Link to={`/financien/inkomen/zzp/${post.businessId}?jaar=${post.year}`}>Inkomen</Link>
    tekst = post.amountOverride
      ? <>Zelf ingevuld. Bij {inkomen} staat {euro(post.calculatedBusiness.revenue)} omzet en {euro(post.calculatedBusiness.costs)} kosten.</>
      : <>Opgeteld uit je ontvangsten en kosten bij {inkomen}.</>
  } else if (post.linked && post.amountOverride) {
    tekst = (
      <>
        Bedrag van de jaaropgave. Volgens <Link to="/financien/lasten">Vaste lasten</Link> is het {euro(post.calculatedAmount)}.{' '}
        <button type="button" className="link-knop" onClick={onBerekend}>Dat bedrag gebruiken</button>
      </>
    )
  } else if (post.linked) {
    tekst = (
      <>
        Uit <Link to="/financien/lasten">Vaste lasten</Link>
        {post.year >= new Date().getFullYear() && ', verwacht tot het eind van het jaar'}. Wijkt de jaaropgave af, vul dat bedrag dan in via Bewerken.
      </>
    )
  } else if (post.expectedAmount != null && post.amount == null) {
    tekst = <>Volgens je contract wordt het ongeveer {euro(post.expectedAmount, { rond: true })}.</>
  } else if (post.expectedAmount != null && !loonVerschil(post)) {
    tekst = 'Klopt met wat je volgens je contract zou verdienen.'
  }
  return tekst && <p className="post__herkomst cijfers">{tekst}</p>
}

export default PostPaneel
