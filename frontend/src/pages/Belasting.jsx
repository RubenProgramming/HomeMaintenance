import { useContext, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowDownTrayIcon, DocumentArrowUpIcon, PlusIcon, ReceiptPercentIcon } from '@heroicons/react/24/outline'
import { CheckIcon } from '@heroicons/react/20/solid'
import { addPostDocument, belastingZipUrl, createPost, getBelastingjaren, getPosten } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { euro } from '../utils/geld'
import { ACCEPTEER, aangifteGroepen, delenOverzicht, metTeken, standaardJaar, verzamelJaar, voorbereiden } from '../utils/belasting'
import Kopieer from '../ui/Kopieer'
import Kop from '../ui/Kop'
import PostPaneel from '../ui/PostPaneel'
import PostSheet from '../ui/PostSheet'
import Info from '../ui/Info'
import Melding from '../ui/Melding'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import '../ui/Lijst.css'
import './VasteLasten.css' // totaalkaart, labels en rijen delen we met Vaste lasten
import '../ui/Belasting.css'
import './Belasting.css'

// Om mee te beginnen bij een leeg jaar: wat de meeste mensen elk jaar nodig hebben
const STARTERS = [
  { kind: 'pension', title: 'Jaaropgave lijfrente' },
  { kind: 'home', title: 'Jaaropgave hypotheek' },
  { kind: 'home', title: 'WOZ-beschikking' },
  { kind: 'bank', title: 'Jaaroverzicht bank' },
]

// Belasting: per belastingjaar wat je verzamelt voor de aangifte inkomstenbelasting.
// - bovenaan de onderdelen van de aangifte als tabs (inkomen, aftrekposten, box 3), elk met
//   hoeveel er al binnen is
// - per tab: de getallen zoals de aangifte ze vraagt, en daaronder de posten (filter: alles of
//   alleen wat nog nodig is; tik op het icoontje om het document meteen toe te voegen)
// Terugkerende posten (jaaropgave, WOZ, ...) zet de backend elk jaar vanzelf als verwacht klaar.
function Belasting() {
  const { versie } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const [params, setParams] = useSearchParams()
  const jaar = Number(params.get('jaar')) || standaardJaar()
  const [paneelId, setPaneelId] = useState(null)
  const [formulier, setFormulier] = useState(null) // null | { soort? } (nieuw) | { post, voorinvulling? } (bewerken)
  const [uploadVoor, setUploadVoor] = useState(null) // post waarvoor de bestandskiezer open is
  const [bezigMet, setBezigMet] = useState(null) // id van de post die nu uploadt
  const [alleenNodig, setAlleenNodig] = useState(false)
  const kiezer = useRef(null)

  const { data, traag, fout, herlaad } = useApi(
    () => Promise.all([getPosten(jaar), getBelastingjaren()]).then(([posten, jaren]) => ({ posten, jaren })),
    `${versie}-${jaar}`,
    { bewaar: `belasting:${jaar}` },
  )

  const jaren = data ? [...new Set([...data.jaren, jaar])].sort((a, b) => b - a) : [jaar]

  const kop = (
    <Kop titel="Belasting" onder={`Belastingjaar ${jaar} · aangifte in ${jaar + 1}`}>
      <button type="button" className="btn belasting__nieuw-knop" onClick={() => setFormulier({})}>
        <PlusIcon aria-hidden />
        Post toevoegen
      </button>
    </Kop>
  )

  const jaarKiezer = (
    <div className="keuzes belasting__jaren" role="radiogroup" aria-label="Belastingjaar">
      {jaren.map((j) => (
        <button key={j} type="button" role="radio" aria-checked={j === jaar} className="keuze" onClick={() => setParams({ jaar: j, ...(params.get('deel') && { deel: params.get('deel') }) }, { replace: true })}>
          {j}
        </button>
      ))}
    </div>
  )

  const formulierSheet = formulier && (
    <PostSheet
      post={formulier.post ?? null}
      voorinvulling={formulier.voorinvulling ?? null}
      soort={formulier.soort}
      jaar={jaar}
      jaren={jaren}
      onOpgeslagen={(p) => {
        herlaad()
        toon({ tekst: formulier.post ? 'Opgeslagen' : `${p.title} toegevoegd` })
        if (!formulier.post && p.year !== jaar) setParams({ jaar: p.year }, { replace: true })
      }}
      onSluit={() => setFormulier(null)}
    />
  )

  if (fout && !data) return <>{kop}{jaarKiezer}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{jaarKiezer}{traag && <LijstLaden rijen={5} />}{formulierSheet}</>

  const paneelPost = paneelId && data.posten.find((p) => p._id === paneelId)
  const delen = delenOverzicht(data.posten)
  // Gekozen tab (in de adresbalk); anders het eerste onderdeel waar nog iets ontbreekt
  const deel = delen.find((d) => d.id === params.get('deel')) ?? delen.find((d) => d.nodig > 0) ?? delen[0]
  const verzamelen = verzamelJaar(jaar)

  function kiesVoor(post) {
    setUploadVoor(post)
    kiezer.current?.click()
  }

  async function uploadGekozen(e) {
    const { bestanden: gekozen, fout: f } = await voorbereiden(e.target.files)
    e.target.value = ''
    const post = uploadVoor
    if (f) return toon({ tekst: f })
    if (!post || gekozen.length === 0) return
    setBezigMet(post._id)
    try {
      for (const f of gekozen) await addPostDocument(post._id, f)
      toon({ tekst: `${post.title}: binnen` })
      herlaad()
    } catch (err) {
      toon({ tekst: err.message })
    }
    setBezigMet(null)
  }

  async function voegStarterToe(starter) {
    try {
      await createPost({ ...starter, year: jaar, status: 'expected', recurring: true })
      herlaad()
    } catch (err) {
      toon({ tekst: err.message })
    }
  }

  return (
    <>
      {kop}
      {jaarKiezer}
      <input ref={kiezer} type="file" accept={ACCEPTEER} multiple hidden onChange={uploadGekozen} />

      {data.posten.length === 0 ? (
        <section className="lasten__welkom belasting__welkom">
          <ReceiptPercentIcon aria-hidden />
          <h2>Alles voor de aangifte over {jaar}, op één plek</h2>
          <p>
            Zet hier wat je nodig hebt: jaaropgaven, giften, zorgkosten. Nog niet binnen? Zet het dan als verwacht op de lijst, dan
            zie je wat nog ontbreekt. Wat elk jaar terugkomt, staat volgend jaar vanzelf weer klaar.
          </p>
          <div className="belasting__starters">
            <span className="veld__label">Snel beginnen</span>
            <div className="keuzes">
              {STARTERS.map((s) => (
                <button key={s.title} type="button" className="keuze keuze--plus" onClick={() => voegStarterToe(s)}>
                  <PlusIcon aria-hidden />
                  {s.title}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setFormulier({})}>
            <PlusIcon aria-hidden />
            Zelf toevoegen
          </button>
        </section>
      ) : (
        <>
          <div className="belasting__delen" role="tablist" aria-label="Onderdeel van de aangifte">
            {delen.map((d) => (
              <button
                key={d.id}
                type="button"
                role="tab"
                id={`tab-${d.id}`}
                aria-selected={d.id === deel.id}
                aria-controls="belasting-deel"
                className="belasting__deel"
                onClick={() => setParams({ jaar, deel: d.id }, { replace: true })}
              >
                <span className="belasting__deel-naam">{d.label}</span>
                <strong className="cijfers">{d.totaal === 0 ? '–' : `${d.binnen} van ${d.totaal}`}</strong>
                <span className="belasting__balk" aria-hidden style={{ '--deel': d.totaal ? d.binnen / d.totaal : 0 }} />
              </button>
            ))}
          </div>

          <section id="belasting-deel" role="tabpanel" aria-labelledby={`tab-${deel.id}`} className="belasting__paneel">
            {deel.posten.length === 0 ? (
              <div className="belasting__leeg">
                <p>{deel.leeg}</p>
                <button type="button" className="btn" onClick={() => setFormulier({ soort: deel.soorten[0] })}>
                  <PlusIcon aria-hidden />
                  Toevoegen
                </button>
              </div>
            ) : (
              <>
                <div className="keuzes belasting__filter" role="radiogroup" aria-label="Welke posten">
                  <button type="button" role="radio" aria-checked={!alleenNodig} className="keuze" onClick={() => setAlleenNodig(false)}>
                    Alles <span className="cijfers">{deel.posten.length}</span>
                  </button>
                  <button type="button" role="radio" aria-checked={alleenNodig} className="keuze" onClick={() => setAlleenNodig(true)}>
                    Nog nodig <span className="cijfers">{deel.nodig}</span>
                  </button>
                </div>
                {alleenNodig && deel.nodig === 0 ? (
                  <p className="belasting__klaar">
                    <CheckIcon aria-hidden />
                    Alles van {deel.label.toLowerCase()} is binnen.
                  </p>
                ) : (
                  <div className="lijst">
                    {aangifteGroepen(deel, alleenNodig).map(({ sleutel, label, icoon: Icoon, info, posten, totaal, voet, letOp }) => (
                      <div key={sleutel} className="groep">
                        {/* Het totaal staat bij wat het optelt: in de kop van de groep */}
                        <div className="groep__kop belasting__groep-kop">
                          {Icoon && <Icoon aria-hidden className="belasting__groep-icoon" />}
                          <span className="belasting__groep-naam">{label}</span>
                          <span className="groep__aantal">{posten.length}</span>
                          {info && <Info>{deel.id === 'box3' ? `Stand op 1 januari ${jaar}. ${info}` : info}</Info>}
                          {totaal && (
                            <span className="groep__rechts">
                              <Kopieer centen={totaal.centen} wat={totaal.wat} aftrek={totaal.aftrek} toon={toon} />
                            </span>
                          )}
                        </div>
                        {posten.map((p, i) => (
                          <PostRij
                            key={p._id}
                            post={p}
                            index={i}
                            verzamelen={verzamelen}
                            bezig={bezigMet === p._id}
                            onOpen={() => setPaneelId(p._id)}
                            onUpload={() => kiesVoor(p)}
                          />
                        ))}
                        {/* Wat de aangifte apart vraagt: gewone en periodieke giften, omzet en kosten, ... */}
                        {voet.length > 0 && (
                          <ul className="belasting__voet">
                            {voet.map((r) => (
                              <li key={r.label}>
                                <span>{r.label}</span>
                                <Kopieer centen={r.centen} wat={r.wat} toon={toon} />
                              </li>
                            ))}
                          </ul>
                        )}
                        {letOp && <p className="belasting__let-op">{letOp}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Voor als de Belastingdienst iets opvraagt, of om alles bij de hand te hebben bij de aangifte */}
          <div className="belasting__download">
            <a className="btn btn--stil" href={belastingZipUrl(jaar)} download={`belasting-${jaar}.zip`}>
              <ArrowDownTrayIcon aria-hidden />
              Alles van {jaar} downloaden (ZIP)
            </a>
            <Info>Per soort een map met de documenten, en een overzicht dat je in Excel opent.</Info>
          </div>
        </>
      )}

      {paneelPost && (
        <PostPaneel
          key={paneelPost._id}
          post={paneelPost}
          onBewerk={(voorinvulling) => setFormulier({ post: paneelPost, voorinvulling })}
          onGewijzigd={(tekst) => {
            herlaad()
            if (tekst) toon({ tekst })
          }}
          onSluit={() => setPaneelId(null)}
        />
      )}
      {formulierSheet}
      <Melding melding={melding} sluit={sluit} />
    </>
  )
}

// Eén post: titel, van wie en hoeveel documenten; rechts het bedrag of de status.
// Nog niet binnen: een knop om het document meteen toe te voegen. Na het belastingjaar komt er
// een oranje "Verwacht" bij; in het lopende jaar is nog niet binnen gewoon (geen label).
function PostRij({ post, index, verzamelen, bezig, onOpen, onUpload }) {
  const aantal = post.documents.length
  // Van wie alleen als het iets toevoegt (niet "Armoedefonds · Armoedefonds")
  const van = post.counterparty && post.counterparty !== post.title ? post.counterparty : null
  const meta = [van, aantal ? `${aantal} ${aantal === 1 ? 'document' : 'documenten'}` : null].filter(Boolean).join(' · ')
  const verwacht = post.status === 'expected'
  return (
    <div className="rij-wrap" style={{ '--i': Math.min(index, 12) }}>
      <div className="rij-clip">
        <div className={`rij lasten__rij ${post.status === 'skipped' ? 'belasting__rij--niet' : ''}`}>
          <span className="rij__hoofd">
            <button type="button" className="rij__titel rij__knop rij__link" onClick={onOpen}>
              {post.title}
            </button>
            <span className="rij__meta">
              {meta || (post.recurring ? 'Elk jaar' : '\u00a0')}
              {verwacht && !verzamelen && <span className="lasten__label lasten__label--amber">Verwacht</span>}
              {post.status === 'skipped' && <span className="lasten__label lasten__label--stil">Niet nodig</span>}
              {post.kind === 'gift' && post.gift?.anbi === false && <span className="lasten__label lasten__label--stil">Geen ANBI</span>}
              {post.kind === 'gift' && post.periodic && post.gift?.anbi !== false && !post.gift?.deedNumber && (
                <span className="lasten__label lasten__label--amber">Transactienr. ontbreekt</span>
              )}
            </span>
          </span>
          <span className="lasten__bedrag cijfers">
            {post.amount != null ? euro(metTeken(post)) : post.status === 'received' ? <CheckIcon className="belasting__vink" aria-label="Binnen" /> : ''}
          </span>
          {verwacht && (
            <button type="button" className="btn btn--stil btn--icoon belasting__upload" onClick={onUpload} disabled={bezig} aria-label={`Document toevoegen voor ${post.title}`} title="Document toevoegen">
              <DocumentArrowUpIcon aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default Belasting
