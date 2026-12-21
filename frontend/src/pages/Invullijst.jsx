import { useContext, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ArrowLeftIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid'
import { getPosten, getVermogen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { standaardJaar, verzamelJaar } from '../utils/belasting'
import { euro } from '../utils/geld'
import { box3Samen, invullijst, voortgang } from '../utils/invullijst'
import FinancienTabs from '../ui/FinancienTabs'
import Info from '../ui/Info'
import Kop from '../ui/Kop'
import Kopieer from '../ui/Kopieer'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import MeerDetails from '../ui/MeerDetails'
import Melding from '../ui/Melding'
import PostSheet from '../ui/PostSheet'
import './Invullijst.css'

// De invullijst: open hem naast de aangifte op belastingdienst.nl. Zelfde volgorde, tik op een bedrag
// om het te kopiëren. Wat nog ontbreekt staat in het oranje; tik erop om het in te vullen.
function Invullijst() {
  const { versie } = useContext(AppContext)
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
    <>
      <Kop titel="Financiën" />
      <FinancienTabs />
      <Link className="btn btn--stil invul__terug" to={`/financien/aangifte?jaar=${jaar}`}>
        <ArrowLeftIcon aria-hidden />
        Aangifte {jaar}
      </Link>
      <h2 className="invul__titel">Invullijst {jaar}</h2>
    </>
  )
  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden rijen={5} />}</>

  const secties = invullijst({ ...data, jaar })
  const { klaar, totaal, mist } = voortgang(secties)
  const samen = box3Samen(data.posten, jaar)

  function vulIn(vak) {
    if (vak.rekeningId) return navigate('/financien/vermogen')
    setPost(data.posten.find((p) => p._id === vak.postId) ?? null)
  }

  const sectie = (s) => s.groepen.map((g, i) => (
    <div key={g.titel ?? i} className="groep">
      {g.titel && (
        <div className="invul__groep">
          {g.titel} {g.info && <Info>{g.info}</Info>}
        </div>
      )}
      {g.vakken.map((v, j) => <Vak key={`${v.label}-${v.postId ?? v.rekeningId ?? j}`} vak={v} toon={toon} onVulIn={() => vulIn(v)} />)}
    </div>
  ))

  return (
    <>
      {kop}
      {totaal === 0 ? (
        <p className="gedempt-tekst">Er staat nog niets op de lijst voor {jaar}. Voeg eerst je inkomen, rekeningen en aftrekposten toe.</p>
      ) : (
        <>
          <div className="invul__stand">
            <strong>{mist.length === 0 ? 'Alles op deze lijst is ingevuld' : `${klaar} van ${totaal} vakken ingevuld`}</strong>
            <span>
              {verzamelJaar(jaar)
                ? `${jaar} loopt nog: de aangifte doe je vanaf 1 maart ${jaar + 1}.`
                : 'Leg deze lijst naast de aangifte en tik op een bedrag om het te kopiëren.'}
            </span>
            {!verzamelJaar(jaar) && (
              <a href="https://www.belastingdienst.nl/mijn" target="_blank" rel="noopener noreferrer">
                Naar Mijn Belastingdienst <ArrowTopRightOnSquareIcon aria-hidden />
              </a>
            )}
          </div>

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
    <div className="invul__vak">
      <span className="invul__label">
        {vak.label}
        {vak.klein && <small>{vak.klein}</small>}
        {vak.letOp && <small className="invul__let-op">{vak.letOp}</small>}
      </span>
      {vak.mist ? (
        <button type="button" className="invul__mist" onClick={onVulIn}>{vak.mist}</button>
      ) : (
        <Kopieer centen={vak.centen} tekst={vak.tekst} wat={vak.wat} toon={toon} />
      )}
    </div>
  )
}

export default Invullijst
