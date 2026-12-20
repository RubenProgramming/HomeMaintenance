import { useContext, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowDownTrayIcon, DocumentArrowUpIcon, PlusIcon, ReceiptPercentIcon } from '@heroicons/react/24/outline'
import { CheckIcon } from '@heroicons/react/20/solid'
import { addPostDocument, belastingZipUrl, createPost, getBelastingjaren, getPosten } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { euro } from '../utils/geld'
import { ACCEPTEER, BELASTING_SOORTEN, BOX3_TYPES, box3Overzicht, box3Type, giftenOverzicht, INKOMEN_TYPES, inkomenOverzicht, inkomenType, metTeken, overzicht, standaardJaar, voorbereiden } from '../utils/belasting'
import { Box3Kaart, GiftenKaart, InkomenKaart } from '../ui/AangifteKaarten'
import Kop from '../ui/Kop'
import PostPaneel from '../ui/PostPaneel'
import PostSheet from '../ui/PostSheet'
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
// - bovenaan hoeveel er al binnen is, en de bedragen per soort (bijv. totaal aan giften)
// - "Nog verwacht": wat nog ontbreekt; tik op het icoontje om het document meteen toe te voegen
// - daaronder alles per soort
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
        <button key={j} type="button" role="radio" aria-checked={j === jaar} className="keuze" onClick={() => setParams({ jaar: j }, { replace: true })}>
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

  const { binnen, totaal, verwacht, perSoort } = overzicht(data.posten)
  const paneelPost = paneelId && data.posten.find((p) => p._id === paneelId)
  const metBedrag = perSoort.filter((g) => g.bedrag !== 0)
  const box3 = box3Overzicht(data.posten)
  const giften = giftenOverzicht(data.posten)
  const inkomen = inkomenOverzicht(data.posten)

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
          <section className="lasten__totaal belasting__voortgang" aria-label="Voortgang">
            <div className="belasting__teller">
              <span className="lasten__totaal-label">Binnen</span>
              <strong className="serif cijfers">
                {binnen} van {totaal}
              </strong>
              <span
                className="belasting__balk"
                role="progressbar"
                aria-label="Documenten binnen"
                aria-valuemin={0}
                aria-valuemax={totaal}
                aria-valuenow={binnen}
                style={{ '--deel': totaal ? binnen / totaal : 0 }}
              />
            </div>
            {metBedrag.length > 0 && (
              <ul className="lasten__rekeningen">
                {metBedrag.map((g) => (
                  <li key={g.soort}>
                    <span>{BELASTING_SOORTEN[g.soort].label}</span>
                    <span className="cijfers">{euro(g.bedrag)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {verwacht.length > 0 && (
            <section className="belasting__verwacht" aria-labelledby="kop-verwacht">
              <h2 id="kop-verwacht">Nog verwacht</h2>
              <ul>
                {verwacht.map((p) => (
                  <li key={p._id} className="belasting__verwacht-rij">
                    <button type="button" className="belasting__verwacht-naam" onClick={() => setPaneelId(p._id)}>
                      <strong>{p.title}</strong>
                      <span>{[BELASTING_SOORTEN[p.kind].label, p.counterparty].filter(Boolean).join(' · ')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn belasting__upload"
                      onClick={() => kiesVoor(p)}
                      disabled={bezigMet === p._id}
                      aria-label={`Document toevoegen voor ${p.title}`}
                    >
                      <DocumentArrowUpIcon aria-hidden />
                      <span>{bezigMet === p._id ? 'Bewaren…' : 'Document'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {inkomen && <InkomenKaart inkomen={inkomen} jaar={jaar} onOpen={setPaneelId} toon={toon} />}
          {giften && <GiftenKaart giften={giften} jaar={jaar} onOpen={setPaneelId} toon={toon} />}
          {box3 && <Box3Kaart box3={box3} jaar={jaar} onOpen={setPaneelId} toon={toon} />}

          <div className="lijst">
            {perSoort.map(({ soort, posten, bedrag }) => {
              const { label, icoon: Icoon } = BELASTING_SOORTEN[soort]
              return (
                <div key={soort} className="groep">
                  <div className="groep__kop">
                    <Icoon aria-hidden className="belasting__groep-icoon" />
                    {label}
                    <span className="groep__aantal">{posten.length}</span>
                    {bedrag !== 0 && <span className="groep__rechts cijfers">{euro(bedrag)}</span>}
                  </div>
                  {posten.map((p, i) => (
                    <PostRij key={p._id} post={p} index={i} onOpen={() => setPaneelId(p._id)} />
                  ))}
                </div>
              )
            })}
          </div>

          {/* Voor als de Belastingdienst iets opvraagt, of om alles bij de hand te hebben bij de aangifte */}
          <div className="belasting__download">
            <a className="btn btn--stil" href={belastingZipUrl(jaar)} download={`belasting-${jaar}.zip`}>
              <ArrowDownTrayIcon aria-hidden />
              Alles van {jaar} downloaden (ZIP)
            </a>
            <span className="zwak-tekst">Per soort een map met de documenten, en een overzicht dat je in Excel opent.</span>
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

// Eén post: titel, van wie en hoeveel documenten; rechts het bedrag of de status
function PostRij({ post, index, onOpen }) {
  const aantal = post.documents.length
  const type = post.kind === 'bank' ? BOX3_TYPES[box3Type(post)].label : post.kind === 'income' ? INKOMEN_TYPES[inkomenType(post)].label : null
  const meta = [type, post.counterparty, aantal ? `${aantal} ${aantal === 1 ? 'document' : 'documenten'}` : null].filter(Boolean).join(' · ')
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
              {post.status === 'expected' && <span className="lasten__label lasten__label--amber">Verwacht</span>}
              {post.status === 'skipped' && <span className="lasten__label lasten__label--stil">Niet nodig</span>}
            </span>
          </span>
          <span className="lasten__bedrag cijfers">
            {post.amount != null ? euro(metTeken(post)) : post.status === 'received' ? <CheckIcon className="belasting__vink" aria-label="Binnen" /> : ''}
          </span>
        </div>
      </div>
    </div>
  )
}

export default Belasting
