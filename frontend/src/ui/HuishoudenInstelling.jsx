import { useContext, useState } from 'react'
import { useApi } from '../hooks/useApi'
import { getHuishouden, maakUitnodiging, trekUitnodigingIn, updateMijnNaam, verlaatHuishouden, zetInloggenAan } from '../api'
import { formatDatum } from '../utils/datum'
import { naamVan, opsomming } from '../utils/huishouden'
import { AppContext } from './appContext'
import KleinFormulier from './KleinFormulier'
import Popmenu from './Popmenu'
import Rij, { Label } from './Rij'
import Sheet from './Sheet'
import VerwijderSheet from './VerwijderSheet'
import './HuishoudenInstelling.css'

// Cloudflare bepaalt wie er bij de inlogpagina een code krijgt. Dat kan de app niet zelf regelen.
const CLOUDFLARE = 'https://one.dash.cloudflare.com/'

// Na het wisselen van huishouden of inloggen klopt niets meer van wat de app onthouden heeft
const opnieuwBeginnen = () => window.location.assign('/')

// Blok in Instellingen: wie er in huis zijn, iemand uitnodigen en weer uit elkaar gaan.
// Eerst moet de app weten wie er inlogt, anders ziet iedereen alles van de eerste gebruiker.
function HuishoudenInstelling({ toon }) {
  const { versie, ververs } = useContext(AppContext)
  const { data, herlaad } = useApi(getHuishouden, versie, { bewaar: 'huishouden' })
  const [bezig, setBezig] = useState(false)
  const [open, setOpen] = useState(null) // null | 'naam' | 'weg' | { uitnodiging: link }

  async function doe(actie) {
    setBezig(true)
    try {
      await actie()
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    } finally {
      setBezig(false)
    }
  }

  if (!data) return <div className="huishouden" aria-busy="true"><div className="skelet" style={{ width: '60%', height: 14 }} /></div>

  if (!data.signIn) {
    return (
      <div className="huishouden">
        <p>
          De app kijkt nog niet wie er inlogt. Zet dat eerst aan, dan kun je daarna iemand uitnodigen. Alles wat er nu in
          staat is dan van jou.
        </p>
        {data.canEnable ? (
          <>
            <p className="gedempt-tekst">Je bent nu ingelogd als <strong>{data.canEnable}</strong>.</p>
            <button
              type="button"
              className="btn"
              disabled={bezig}
              onClick={() => doe(async () => {
                await zetInloggenAan()
                opnieuwBeginnen()
              })}
            >
              {bezig ? 'Aanzetten…' : 'Inloggen aanzetten'}
            </button>
          </>
        ) : (
          <p className="gedempt-tekst">Dit kan alleen als je de app opent via de inlogpagina van Cloudflare.</p>
        )}
      </div>
    )
  }

  const ik = data.members.find((lid) => lid.me)
  const anderen = opsomming(data.members.filter((lid) => !lid.me).map(naamVan))

  return (
    <div className="huishouden">
      <div className="lijst">
        {data.members.map((lid, i) => (
          <Rij
            key={lid._id}
            index={i}
            titel={naamVan(lid)}
            meta={lid.name && lid.email}
            labels={lid.me && <Label>Jij</Label>}
            achter={lid.me && <button type="button" className="btn btn--stil" onClick={() => setOpen('naam')}>{lid.name ? 'Wijzigen' : 'Naam invullen'}</button>}
          />
        ))}
        {data.invites.map((uitnodiging, i) => (
          <Rij
            key={uitnodiging._id}
            index={data.members.length + i}
            titel="Uitnodiging"
            meta={`Geldig tot ${formatDatum(uitnodiging.expiresAt)}`}
            achter={
              <Popmenu
                label="Acties voor de uitnodiging"
                items={[{
                  label: 'Intrekken',
                  onKies: () => doe(async () => {
                    await trekUitnodigingIn(uitnodiging._id)
                    herlaad()
                    toon({ tekst: 'De link werkt niet meer' })
                  }),
                }]}
              />
            }
          />
        ))}
      </div>
      <div className="huishouden__knoppen">
        <button
          type="button"
          className="btn"
          disabled={bezig}
          onClick={() => doe(async () => {
            const { code } = await maakUitnodiging()
            herlaad()
            setOpen({ uitnodiging: `${window.location.origin}/uitnodiging/${code}` })
          })}
        >
          Iemand uitnodigen
        </button>
        {data.members.length > 1 && (
          <button type="button" className="btn btn--weg" onClick={() => setOpen('weg')}>Uit dit huishouden gaan…</button>
        )}
      </div>

      {open === 'naam' && (
        <NaamSheet
          naam={ik?.name ?? ''}
          onOpgeslagen={() => {
            herlaad()
            ververs()
            toon({ tekst: 'Naam opgeslagen' })
          }}
          onSluit={() => setOpen(null)}
        />
      )}
      {open?.uitnodiging && <LinkSheet link={open.uitnodiging} toon={toon} onSluit={() => setOpen(null)} />}
      {open === 'weg' && (
        <WegSheet anderen={anderen} onSluit={() => setOpen(null)} />
      )}
    </div>
  )
}

// Wie de apparaten houdt kies je hier zelf: daarna kun je er niet meer bij als ze bij de ander blijven
function WegSheet({ anderen, onSluit }) {
  const [apparaten, setApparaten] = useState('both')
  const uitleg = {
    both: `Jij krijgt een kopie van alles bij Mijn huis, met de taken, het logboek en de bestanden. Wat je daarna wijzigt, ziet ${anderen} niet meer.`,
    stay: `Let op: jouw Mijn huis is daarna leeg. Alles blijft bij ${anderen}.`,
    take: `Let op: Mijn huis van ${anderen} is daarna leeg. Alles gaat met jou mee.`,
  }
  return (
    <VerwijderSheet
      titel="Uit dit huishouden gaan?"
      knop="Uit huis gaan"
      bezigTekst="Verhuizen…"
      actie={() => verlaatHuishouden(apparaten)}
      onVerwijderd={opnieuwBeginnen}
      onSluit={onSluit}
      keuze={
        <label className="veld">
          <span className="veld__label">Wie houdt de apparaten?</span>
          <select className="invoer" value={apparaten} onChange={(e) => setApparaten(e.target.value)}>
            <option value="both">Iedereen houdt ze</option>
            <option value="stay">Ze blijven bij {anderen}</option>
            <option value="take">Ze gaan met mij mee</option>
          </select>
          <span className="veld__hint">{uitleg[apparaten]}</span>
        </label>
      }
    >
      Je eigen financiën gaan met je mee en zijn weer alleen van jou.
    </VerwijderSheet>
  )
}

function NaamSheet({ naam, onOpgeslagen, onSluit }) {
  const [nieuw, setNieuw] = useState(naam)
  async function bewaar() {
    await updateMijnNaam(nieuw.trim())
    onOpgeslagen()
  }
  return (
    <KleinFormulier titel="Je naam" bewaar={bewaar} onSluit={onSluit}>
      <label className="veld">
        <span className="veld__label">Naam</span>
        <input className="invoer" value={nieuw} onChange={(e) => setNieuw(e.target.value)} required maxLength={40} autoComplete="given-name" />
        <span className="veld__hint">Zo zien je huisgenoten van wie iets is.</span>
      </label>
    </KleinFormulier>
  )
}

function LinkSheet({ link, toon, onSluit }) {
  async function deel() {
    try {
      if (navigator.share) await navigator.share({ title: 'Mijn huis', text: 'Kom je bij mijn huishouden in de app Mijn huis?', url: link })
      else {
        await navigator.clipboard.writeText(link)
        toon({ tekst: 'Link gekopieerd' })
      }
    } catch (err) {
      if (err.name !== 'AbortError') toon({ tekst: 'Dat lukte niet. Kopieer de link met de hand.', fout: true })
    }
  }
  return (
    <Sheet
      titel="Iemand uitnodigen"
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Klaar</button>
          <button type="button" className="btn btn--primair" onClick={deel}>{navigator.share ? 'Link versturen' : 'Link kopiëren'}</button>
        </>
      )}
    >
      <ol className="huishouden__stappen">
        <li>
          Laat eerst het e-mailadres van de ander toe in <a href={CLOUDFLARE} target="_blank" rel="noreferrer">Cloudflare</a>.
          Kies daar Access, dan de app, en zet het adres bij de regel waar jouw adres ook staat.
        </li>
        <li>Verstuur daarna deze link. Hij is een week geldig en werkt één keer.</li>
      </ol>
      <input className="invoer" readOnly value={link} aria-label="Link van de uitnodiging" onFocus={(e) => e.target.select()} />
    </Sheet>
  )
}

export default HuishoudenInstelling
