import { useContext, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid'
import { getPosten } from './api'
import { getVermogen } from '../vermogen/api'
import { useApi } from '../../hooks/useApi'
import { useMelding } from '../../hooks/useMelding'
import { vanWie } from '../../utils/huishouden'
import { AppContext } from '../../ui/appContext'
import { standaardJaar, verzamelJaar } from './regels'
import { euro } from '../../utils/geld'
import { box3Samen, invullijst, voortgang } from './invulregels'
import Info from '../../ui/Info'
import FinKop from '../../ui/FinKop'
import Kopieer from '../../ui/Kopieer'
import { LijstFout, LijstLaden, LijstLeeg } from '../../ui/LijstStatus'
import MeerDetails from '../../ui/MeerDetails'
import Voortgang from '../../ui/Voortgang'
import Melding from '../../ui/Melding'
import Rij, { GroepKop } from '../../ui/Rij'
import PostSheet from './PostSheet'
import './Invullijst.css'

// De invullijst: open hem naast de aangifte op belastingdienst.nl. Zelfde volgorde, tik op een bedrag
// om het te kopiëren. Wat nog ontbreekt staat in het oranje; tik erop om het in te vullen.
function Invullijst() {
  const { versie, huishouden } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const jaar = Number(params.get('jaar')) || standaardJaar()
  const [post, setPost] = useState(null)
  const { data, traag, fout, herlaad } = useApi(
    // Na elkaar: Vermogen koppelt eerst de rekeningen aan de posten
    async () => {
      const vermogen = await getVermogen()
      return { rekeningen: vermogen.accounts, posten: await getPosten(jaar) }
    },
    `${versie}-${jaar}`,
    { bewaar: `invullijst:${jaar}` },
  )

  const kop = (
    <FinKop titel={`Invullijst ${jaar}`} terug={[`/financien/aangifte?jaar=${jaar}`, `Aangifte ${jaar}`]} />
  )
  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden rijen={5} />}</>

  // De aangifte is van jezelf: een rekening die een ander met je deelt hoort er niet in
  const rekeningen = data.rekeningen.filter((r) => vanWie(r, huishouden).vanMij)
  const secties = invullijst({ ...data, rekeningen, jaar })
  const { klaar, totaal, mist } = voortgang(secties)
  const samen = box3Samen(data.posten, jaar)

  function vulIn(vak) {
    if (vak.rekeningId) return navigate(`/financien/rekening/${vak.rekeningId}`)
    setPost(data.posten.find((p) => p._id === vak.postId) ?? null)
  }

  const sectie = (s) => s.groepen.map((g, i) => (
    <div key={g.titel ?? i} className="groep">
      {g.titel && <GroepKop titel={g.titel} info={g.info && <Info>{g.info}</Info>} />}
      {g.vakken.map((v, j) => <Vak key={`${v.label}-${v.postId ?? v.rekeningId ?? j}`} vak={v} toon={toon} onVulIn={() => vulIn(v)} />)}
    </div>
  ))

  return (
    <>
      {kop}
      {totaal === 0 ? (
        <LijstLeeg
          titel={`Er staat nog niets op de lijst voor ${jaar}`}
          knop={<Link className="btn" to={`/financien/aangifte?jaar=${jaar}`}>Naar Aangifte {jaar}</Link>}
        >
          De lijst vult zich met je inkomen, rekeningen en aftrekposten.
        </LijstLeeg>
      ) : (
        <>
          <div className="kolommen">
            <div className="kolommen__zij invul__stand">
                {mist.length === 0 ? <strong>Alles op deze lijst is ingevuld</strong> : <Voortgang klaar={klaar} totaal={totaal} wat="vakken ingevuld" />}
                <span>
                  {verzamelJaar(jaar)
                    ? `${jaar} loopt nog: de aangifte doe je vanaf 1 maart ${jaar + 1}.`
                    : 'Leg deze lijst naast de aangifte en tik op een bedrag om het te kopiëren.'}
                </span>
                {/* Zo hoef je niet te zoeken waar nog iets moet */}
                {mist.length > 0 && (
                  <button type="button" className="btn invul__volgende" onClick={() => vulIn(mist[0])}>Volgende invullen: {mist[0].label.toLowerCase()}</button>
                )}
                {!verzamelJaar(jaar) && (
                  <a href="https://www.belastingdienst.nl/mijn" target="_blank" rel="noopener noreferrer">
                    Naar Mijn Belastingdienst <ArrowTopRightOnSquareIcon aria-hidden />
                  </a>
                )}
            </div>

            <div className="kolommen__hoofd">
              {secties.filter((s) => !s.extra).map((s) => (
                <section key={s.id} aria-labelledby={`invul-${s.id}`}>
                  <h3 id={`invul-${s.id}`} className="invul__kop">{s.titel}</h3>
                  {s.uitleg && <p className="invul__uitleg">{s.uitleg}</p>}
                  <div className="lijst">{sectie(s)}</div>
                  {s.id === 'box3' && samen && (
                    <p className="invul__uitleg invul__samen">
                      Samen {euro(samen.saldo, { rond: true })}, {samen.eronder ? 'onder' : 'boven'} het heffingsvrij vermogen van {euro(samen.vrij, { rond: true })} per persoon.
                    </p>
                  )}
                </section>
              ))}
              {secties.filter((s) => s.extra).map((s) => (
                <MeerDetails key={s.id} titel={s.titel} samenvatting="alleen als dat lager is">
                  <p className="invul__uitleg">Vul dit in als je wilt dat de Belastingdienst met je echte rendement rekent. De aangifte neemt dan wat voor jou het laagst is.</p>
                  <div className="lijst">{sectie(s)}</div>
                </MeerDetails>
              ))}
              <p className="invul__uitleg invul__slot">Dit is hulp bij het overnemen, geen belastingadvies. Klopt een vooraf ingevuld bedrag niet met je eigen stukken, zoek dan eerst uit waarom.</p>
            </div>
          </div>
        </>
      )}

      {post && (
        <PostSheet
          post={post}
          jaar={jaar}
          jaren={[jaar]}
          onOpgeslagen={() => {
            herlaad()
            toon({ tekst: 'Opgeslagen' })
          }}
          onSluit={() => setPost(null)}
        />
      )}
      <Melding melding={melding} sluit={sluit} />
    </>
  )
}

function Vak({ vak, toon, onVulIn }) {
  return (
    <Rij
      titel={vak.label}
      meta={vak.klein}
      labels={vak.letOp && <span className="invul__let-op">{vak.letOp}</span>}
      achter={
        vak.mist ? (
          <button type="button" className="invul__mist rij__link" onClick={onVulIn}>{vak.mist}</button>
        ) : (
          <Kopieer centen={vak.centen} tekst={vak.tekst} wat={vak.wat} toon={toon} />
        )
      }
    />
  )
}

export default Invullijst
