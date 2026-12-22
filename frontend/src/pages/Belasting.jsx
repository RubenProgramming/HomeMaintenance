import { useContext, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowDownTrayIcon, ClipboardDocumentListIcon, DocumentArrowUpIcon, PlusIcon, ReceiptPercentIcon } from '@heroicons/react/24/outline'
import { CheckIcon } from '@heroicons/react/20/solid'
import { addPostDocument, belastingZipUrl, createPost, getBelastingjaren, getPosten } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { euro } from '../utils/geld'
import { ACCEPTEER, aangifteGroepen, delenOverzicht, metTeken, standaardJaar, verzamelJaar, voorbereiden } from '../utils/belasting'
import Kopieer from '../ui/Kopieer'
import JaarKeuze from '../ui/JaarKeuze'
import FinKop from '../ui/FinKop'
import MeerDetails from '../ui/MeerDetails'
import PostPaneel from '../ui/PostPaneel'
import Rij, { GroepKop, Label } from '../ui/Rij'
import PostSheet from '../ui/PostSheet'
import Info from '../ui/Info'
import KeuzeLijst from '../ui/KeuzeLijst'
import Voortgang from '../ui/Voortgang'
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
// - bovenaan wat nog nodig is (tik op het icoontje om het document meteen toe te voegen)
// - daaronder, ingeklapt, alles per onderdeel van de aangifte, met de getallen zoals de
//   aangifte ze vraagt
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

  const kop = <FinKop titel="Aangifte" terug={['/financien', 'Mijn financiën']} toevoegen={{ label: 'Post toevoegen', onKies: () => setFormulier({}) }} />

  const jaarKiezer = (
    <JaarKeuze
      label="Belastingjaar"
      jaren={jaren}
      jaar={jaar}
      onKies={(j) => setParams({ jaar: j }, { replace: true })}
      uitleg={`Aangifte in ${jaar + 1}`}
    />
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
  const nodig = delen.flatMap((d) => d.posten.filter((p) => p.status === 'expected'))
  const verzamelen = verzamelJaar(jaar)
  const meetellen = data.posten.filter((p) => p.status !== 'skipped').length

  function kiesVoor(post) {
    setUploadVoor(post)
    kiezer.current?.click()
  }

  async function uploadGekozen(e) {
    const { bestanden: gekozen, fout: f } = await voorbereiden(e.target.files)
    e.target.value = ''
    const post = uploadVoor
    if (f) return toon({ tekst: f, fout: true })
    if (!post || gekozen.length === 0) return
    setBezigMet(post._id)
    try {
      for (const f of gekozen) await addPostDocument(post._id, f)
      toon({ tekst: `${post.title}: binnen` })
      herlaad()
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    }
    setBezigMet(null)
  }

  async function voegStarterToe(starter) {
    try {
      await createPost({ ...starter, year: jaar, status: 'expected', recurring: true })
      herlaad()
    } catch (err) {
      toon({ tekst: err.message, fout: true })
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
            <KeuzeLijst label="Snel beginnen" opties={STARTERS.map((s) => ({ label: s.title, icoon: PlusIcon, onKies: () => voegStarterToe(s) }))} />
          </div>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setFormulier({})}>
            <PlusIcon aria-hidden />
            Zelf toevoegen
          </button>
        </section>
      ) : (
        <>
          <div className="kolommen">
            {nodig.length > 0 ? (
              <section aria-labelledby="kop-nodig">
                <Voortgang klaar={meetellen - nodig.length} totaal={meetellen} wat="binnen" />
                <h2 id="kop-nodig" className="inkomen__kop">Nog nodig</h2>
                <p className="belasting__hint">Tik op het icoon om het document toe te voegen, of op de naam voor de details.</p>
                <div className="lijst">
                  {nodig.map((p, i) => (
                    <PostRij key={p._id} post={p} index={i} verzamelen={verzamelen} bezig={bezigMet === p._id} onOpen={() => setPaneelId(p._id)} onUpload={() => kiesVoor(p)} />
                  ))}
                </div>
              </section>
            ) : (
              <p className="belasting__compleet">
                <CheckIcon aria-hidden />
                Alles op je lijst is binnen.
              </p>
            )}
            <div className="kolommen__zij">
              <Link className={`btn belasting__invullen ${nodig.length ? '' : 'btn--primair'}`} to={`/financien/aangifte/invullen?jaar=${jaar}`}>
                <ClipboardDocumentListIcon aria-hidden />
                Invullijst voor de aangifte
              </Link>
              <p className="belasting__zij alleen-breed">Alles in de volgorde van de aangifte zelf. Tik op een bedrag om het te kopiëren.</p>
            </div>

            {/* key: een ander jaar begint weer ingeklapt. Via een link naar een onderdeel staat het meteen open. */}
            <MeerDetails key={jaar} titel="Alles per onderdeel" samenvatting={`${data.posten.length} ${data.posten.length === 1 ? 'post' : 'posten'}`} open={params.has('deel')}>
              {delen.filter((d) => d.posten.length > 0).map((deel) => (
                <section key={deel.id} aria-labelledby={`deel-${deel.id}`}>
                  <h2 id={`deel-${deel.id}`} className="inkomen__kop belasting__kop">{deel.label}</h2>
                  <div className="lijst">
                    {aangifteGroepen(deel).map(({ sleutel, label, icoon: Icoon, info, posten, totaal, voet, letOp }) => (
                      <div key={sleutel} className="groep">
                        <GroepKop
                          titel={label}
                          icoon={Icoon}
                          aantal={posten.length}
                          info={info && <Info>{deel.id === 'box3' ? `Stand op 1 januari ${jaar}. ${info}` : info}</Info>}
                        >
                          {totaal && <Kopieer centen={totaal.centen} wat={totaal.wat} aftrek={totaal.aftrek} toon={toon} />}
                        </GroepKop>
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
                </section>
              ))}
            </MeerDetails>
          </div>

          {/* Voor als de Belastingdienst iets opvraagt, of om alles bij de hand te hebben bij de aangifte */}
          <div className="belasting__download">
            <a className="btn btn--stil" href={belastingZipUrl(jaar)} download={`belasting-${jaar}.zip`}>
              <ArrowDownTrayIcon aria-hidden />
              Alles van {jaar} downloaden
            </a>
            <Info>Per soort een map met de documenten, en een overzicht dat je in Excel opent, samen in één ZIP-bestand.</Info>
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

// Eén post: titel, van wie en hoeveel documenten; rechts het bedrag en achteraan de status.
// Nog niet binnen: een knop om het document meteen toe te voegen. Na het belastingjaar komt er
// een oranje "Verwacht" bij; in het lopende jaar is nog niet binnen gewoon (geen label).
function PostRij({ post, index, verzamelen, bezig, onOpen, onUpload }) {
  const aantal = post.documents.length
  // Van wie alleen als het iets toevoegt (niet "Armoedefonds · Armoedefonds")
  const van = post.counterparty && post.counterparty !== post.title ? post.counterparty : null
  const meta = [van, aantal ? `${aantal} ${aantal === 1 ? 'document' : 'documenten'}` : null].filter(Boolean).join(' · ')
  const verwacht = post.status === 'expected'
  const gift = post.kind === 'gift' ? post.gift ?? {} : null
  return (
    <Rij
      index={index}
      onOpen={onOpen}
      titel={post.title}
      uit={post.status === 'skipped'}
      meta={meta || (post.recurring ? 'Elk jaar' : null)}
      labels={
        <>
          {verwacht && !verzamelen && <Label toon="amber">Verwacht</Label>}
          {post.status === 'skipped' && <Label>Niet nodig</Label>}
          {gift?.anbi === false && <Label>Geen ANBI</Label>}
          {gift && post.periodic && gift.anbi !== false && !gift.deedNumber && <Label toon="amber">Transactienr. ontbreekt</Label>}
        </>
      }
      bedrag={post.amount != null ? euro(metTeken(post)) : null}
      // Achteraan de status: binnen = vinkje, nog niet = knop om het document toe te voegen
      achter={
        verwacht ? (
          <button type="button" className="btn btn--stil btn--icoon rij__achter" onClick={onUpload} disabled={bezig} aria-label={`Document toevoegen voor ${post.title}`} title="Document toevoegen">
            <DocumentArrowUpIcon aria-hidden />
          </button>
        ) : post.status === 'received' ? (
          <span className="rij__achter rij__klaar" role="img" aria-label="Binnen" title="Binnen">
            <CheckIcon aria-hidden />
          </span>
        ) : (
          <span className="rij__achter" />
        )
      }
    />
  )
}

export default Belasting
