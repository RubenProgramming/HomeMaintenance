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
import { addPostDocument, deletePost, deletePostDocument, getPostDocumentPdf, leesPostDocument, postDocumentUrl, updatePost } from '../api'
import { formatDatum } from '../utils/datum'
import { euro } from '../utils/geld'
import { ACCEPTEER, AKTE, BELASTING_SOORTEN, BOX3_TYPES, BOX3_VELDEN, INKOMEN_TYPES, loonVerschil, STATUS, ZZP_VORM, box3Label, box3Type, inkomenType, isAfbeelding, voorbereiden, zzpStukken, zzpWinst } from '../utils/belasting'
import Sheet from './Sheet'
import VerwijderSheet from './VerwijderSheet'
import Popmenu from './Popmenu'
import './ContractPaneel.css'
import './Belasting.css'
import './ContractSheet.css' // polis__bezig

// pdf.js is groot: pas laden als je een PDF opent (zelfde lezer als bij handleidingen)
const PdfLezer = lazy(() => import('./HandleidingLezer'))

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
  const meta = [soort.label, post.counterparty, `belastingjaar ${post.year}`].filter(Boolean).join(' · ')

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
    ['Status', STATUS[post.status]],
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
  ].filter(([, waarde]) => waarde)

  return (
    <>
      <Sheet titel={post.title} onSluit={onSluit} focusVeld={false}>
        {({ sluit }) => (
          <div className="contract">
            <p className="contract__meta">{meta}</p>

            <section className="contract__bedrag" aria-label="Bedrag">
              <span className="contract__bedrag-groot serif cijfers">
                {zzp ? (winst != null ? euro(Math.abs(winst)) : '–') : post.amount != null ? euro(post.amount) : '–'}
              </span>
              <span className="contract__bedrag-per">
                {zzp
                  ? winst == null ? 'omzet en kosten nog invullen' : winst < 0 ? `verlies ${post.year}` : `winst ${post.year}`
                  : <>
                      {type ? `${BOX3_TYPES[type].bedrag.toLowerCase()} ${post.year}` : loon ? `fiscaal loon ${post.year}` : ''}
                      {post.amount == null && `${type || loon ? ': ' : ''}nog niet ingevuld`}
                    </>}
              </span>
            </section>

            {post.status === 'expected' && (
              <p className="contract__let-op contract__let-op--amber">
                <strong>Nog niet binnen.</strong> Voeg het document toe zodra je het hebt. {soort.hint}
              </p>
            )}
            {post.expectedAmount != null && <LoonVergelijk post={post} />}
            {post.calculatedBusiness && (
              <p className="contract__let-op contract__let-op--stil">
                {post.amountOverride ? (
                  <>
                    Je vulde hier zelf cijfers in. Bij <Link to={`/financien/inkomen/zzp/${post.businessId}?jaar=${post.year}`}>Inkomen</Link> staat{' '}
                    {euro(post.calculatedBusiness.revenue)} omzet en {euro(post.calculatedBusiness.costs)} kosten.
                  </>
                ) : (
                  <>
                    Opgeteld uit je ontvangsten en kosten bij <Link to={`/financien/inkomen/zzp/${post.businessId}?jaar=${post.year}`}>Inkomen</Link>.
                  </>
                )}
              </p>
            )}
            {post.linked && !post.amountOverride && (
              <p className="contract__let-op contract__let-op--stil">
                Uit <Link to="/financien/lasten">Vaste lasten</Link>: het bedrag is wat je in {post.year} aan dit contract betaalt
                {post.year >= new Date().getFullYear() ? ' (verwacht, tot het eind van het jaar)' : ''} en rekent vanzelf mee.
                Wijkt de jaaropgave af? Vul dat bedrag in via Bewerken.
              </p>
            )}
            {post.linked && post.amountOverride && (
              <div className="contract__let-op contract__let-op--stil post__eigen-bedrag">
                <p>
                  Bedrag van de jaaropgave. Volgens <Link to="/financien/lasten">Vaste lasten</Link> is het{' '}
                  <strong className="cijfers">{euro(post.calculatedAmount)}</strong>
                  {post.calculatedAmount != null && post.amount != null && (
                    <>
                      ; de jaaropgave is{' '}
                      {post.amount > post.calculatedAmount ? `${euro(post.amount - post.calculatedAmount)} hoger` : `${euro(post.calculatedAmount - post.amount)} lager`}
                    </>
                  )}
                  .
                </p>
                <button
                  type="button"
                  className="btn btn--stil"
                  onClick={() => doe(() => updatePost(post._id, { amount: null }), 'Weer het berekende bedrag')}
                >
                  <ArrowPathIcon aria-hidden />
                  Berekend bedrag gebruiken
                </button>
              </div>
            )}
            {gift?.anbi === false && (
              <p className="contract__let-op contract__let-op--amber">Geen ANBI: deze gift telt niet mee voor de aftrek.</p>
            )}
            {post.periodic && gift && !gift.deedNumber && (
              <p className="contract__let-op contract__let-op--stil">
                Bij een periodieke gift vraagt de aangifte het transactienummer van de akte. Vul het in via Bewerken.
              </p>
            )}
            {zzp && post.status !== 'skipped' && ontbreekt.length > 0 && (
              <p className="contract__let-op contract__let-op--stil">
                <strong>Nog nodig:</strong> {ontbreekt.map((s) => s.label.toLowerCase()).join(', ')}.
              </p>
            )}
            {post.status === 'skipped' && (
              <p className="contract__let-op contract__let-op--stil">Dit jaar niet nodig. Telt niet mee in je lijst.</p>
            )}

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
                <p className="zwak-tekst post__geen">Nog geen documenten. Een PDF of een foto (bijvoorbeeld van een bevestigingsmail) kan allebei.</p>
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

            {post.notes && (
              <section aria-labelledby="kop-notities">
                <h3 id="kop-notities" className="contract__kop">Notities</h3>
                <p className="contract__notities">{post.notes}</p>
              </section>
            )}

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

// De jaaropgave naast wat we op grond van je contract verwachtten. Een klein verschil (tot 1%) is afronding.
function LoonVergelijk({ post }) {
  const verschil = loonVerschil(post)
  if (post.amount == null) {
    return <p className="contract__let-op contract__let-op--stil">Volgens je contract verwacht: ongeveer <strong className="cijfers">{euro(post.expectedAmount, { rond: true })}</strong> fiscaal loon.</p>
  }
  if (!verschil) return <p className="contract__let-op contract__let-op--stil">Klopt met wat je volgens je contract zou verdienen.</p>
  return (
    <p className="contract__let-op contract__let-op--amber">
      Dit is {euro(Math.abs(verschil), { rond: true })} {verschil > 0 ? 'hoger' : 'lager'} dan verwacht ({euro(post.expectedAmount, { rond: true })}).
      Voor de aangifte telt de jaaropgave. Controleer bij <Link to={`/financien/inkomen?jaar=${post.year}`}>Inkomen</Link> of je bonussen, pensioenpremie en ingangsdatums kloppen.
    </p>
  )
}

export default PostPaneel
