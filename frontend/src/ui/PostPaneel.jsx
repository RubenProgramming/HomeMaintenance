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
import { ACCEPTEER, BELASTING_SOORTEN, STATUS, isAfbeelding, voorbereiden } from '../utils/belasting'
import Sheet from './Sheet'
import Popmenu from './Popmenu'
import './ContractPaneel.css'
import './Belasting.css'
import './ContractSheet.css' // polis__bezig

// pdf.js is groot: pas laden als je een PDF opent (zelfde lezer als bij handleidingen)
const PdfLezer = lazy(() => import('./HandleidingLezer'))

// Wat je ziet als je op een post tikt: bedrag, status, de documenten en wat je ermee kunt.
// Props: post, onBewerk(voorinvulling?), onGewijzigd(tekst?), onSluit
function PostPaneel({ post, onBewerk, onGewijzigd, onSluit }) {
  const [fout, setFout] = useState(null)
  const [uploaden, setUploaden] = useState(false)
  const [leest, setLeest] = useState(null) // fileId dat Claude nu leest
  const [open, setOpen] = useState(null) // document dat je bekijkt
  const kiezer = useRef(null)
  const soort = BELASTING_SOORTEN[post.kind]
  const meta = [soort.label, post.counterparty, `belastingjaar ${post.year}`].filter(Boolean).join(' · ')

  async function doe(actie, tekst, sluit) {
    setFout(null)
    try {
      await actie()
      onGewijzigd(tekst)
      sluit?.()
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

  const gegevens = [
    ['Status', STATUS[post.status]],
    ['Van', post.counterparty],
    ['Datum', post.date && formatDatum(post.date)],
    ['Elk jaar', post.recurring ? 'Ja, staat volgend jaar weer klaar' : null],
    ['Periodiek', post.kind === 'gift' && post.periodic ? 'Periodieke gift' : null],
  ].filter(([, waarde]) => waarde)

  return (
    <>
      <Sheet titel={post.title} onSluit={onSluit} focusVeld={false}>
        {({ sluit }) => (
          <div className="contract">
            <p className="contract__meta">{meta}</p>

            <section className="contract__bedrag" aria-label="Bedrag">
              <span className="contract__bedrag-groot serif cijfers">{post.amount != null ? euro(post.amount) : '–'}</span>
              <span className="contract__bedrag-per">{post.amount != null ? '' : 'bedrag nog niet ingevuld'}</span>
            </section>

            {post.status === 'expected' && (
              <p className="contract__let-op contract__let-op--amber">
                <strong>Nog niet binnen.</strong> Voeg het document toe zodra je het hebt. {soort.hint}
              </p>
            )}
            {post.linked && (
              <p className="contract__let-op contract__let-op--stil">
                Uit <Link to="/lasten">Vaste lasten</Link>: het bedrag is wat je in {post.year} aan dit contract betaalt
                {post.year >= new Date().getFullYear() ? ' (verwacht, tot het eind van het jaar)' : ''} en rekent vanzelf mee.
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
                              onKies: () =>
                                window.confirm(`${d.filename} verwijderen? Dit kan niet ongedaan worden.`) &&
                                doe(() => deletePostDocument(post._id, d.fileId), 'Document verwijderd'),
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

            {fout && <p className="formfout">{fout}</p>}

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
                className="btn btn--stil contract__gevaar"
                onClick={() => {
                  const terug = post.linked
                    ? ' Het contract telt dan niet meer mee voor de belasting.'
                    : post.sourceId
                      ? ' Hij komt ook volgend jaar niet meer terug.'
                      : ''
                  const docs = post.documents.length ? `, met ${post.documents.length === 1 ? 'het document' : `${post.documents.length} documenten`}` : ''
                  if (window.confirm(`${post.title} verwijderen${docs}?${terug} Dit kan niet ongedaan worden.`)) {
                    doe(() => deletePost(post._id), `${post.title} verwijderd`, sluit)
                  }
                }}
              >
                <TrashIcon aria-hidden />
                Verwijderen
              </button>
            </div>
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

export default PostPaneel
