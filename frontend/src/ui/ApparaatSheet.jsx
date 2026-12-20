import { useState } from 'react'
import { getAssets, getLabels } from '../api'
import { useApi } from '../hooks/useApi'
import { createAsset, updateAsset } from '../api'
import { naarInputDatum, vanInputDatum } from '../utils/datum'
import { rijenNaarSpecs, specOnderwerpen, specsNaarRijen } from '../utils/specs'
import KeuzeVeld from './KeuzeVeld'
import MeerDetails from './MeerDetails'
import Sheet from './Sheet'
import SpecsVelden from './SpecsVelden'
import RuimteVelden from './RuimteVelden'
import { ruimtesVan } from '../utils/ruimtes'
import LinksVelden from './LinksVelden'
import { linksNaarVelden, schoneLinks } from '../utils/links'
import './Formulier.css'

// Apparaat toevoegen (apparaat = null) of bewerken.
// Alleen naam en (minstens één) ruimte zijn verplicht; de rest vul je aan wanneer je het weet.
// Ruimtes en categorieën komen uit de lijsten van Instellingen; een nieuwe naam intypen
// mag ook, die komt dan vanzelf in de lijst (zie routers/labels.py).
// - onOpgeslagen(apparaat): na opslaan (bij nieuw: om ernaartoe te gaan)
function ApparaatSheet({ apparaat = null, onOpgeslagen, onSluit }) {
  const nieuw = apparaat === null
  const [form, setForm] = useState({
    name: apparaat?.name ?? '',
    category: apparaat?.category ?? '',
    brand: apparaat?.brand ?? '',
    model: apparaat?.model ?? '',
    installedAt: naarInputDatum(apparaat?.installedAt),
  })
  const [locaties, setLocaties] = useState(ruimtesVan(apparaat))
  const [specs, setSpecs] = useState(specsNaarRijen(apparaat?.specs))
  const [links, setLinks] = useState(linksNaarVelden(apparaat?.links))
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  const { data: lijsten } = useApi(() =>
    Promise.all([getLabels('rooms'), getLabels('categories'), getAssets(true)]).then(([r, c, a]) => ({
      ruimtes: r,
      categorieen: c,
      apparaten: a,
    })),
    null,
    { bewaar: 'apparaat-formulier' },
  )
  const ruimtes = (lijsten?.ruimtes ?? []).map((r) => r.name)
  const categorieen = (lijsten?.categorieen ?? []).map((c) => c.name)
  // Specificatie-onderwerpen van je andere apparaten (zie SpecsVelden)
  const onderwerpen = specOnderwerpen((lijsten?.apparaten ?? []).filter((a) => a._id !== apparaat?._id))

  function wijzig(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    if (locaties.length === 0) {
      setFout('Kies minstens één ruimte.')
      return
    }
    setBezig(true)
    setFout(null)
    // Lege tekstvelden worden null, zodat ze in MongoDB netjes leeg zijn
    const gegevens = {
      name: form.name.trim(),
      locations: locaties,
      category: form.category.trim() || null,
      brand: form.brand.trim() || null,
      model: form.model.trim() || null,
      installedAt: vanInputDatum(form.installedAt),
      specs: rijenNaarSpecs(specs, onderwerpen),
      links: schoneLinks(links),
    }
    try {
      // PATCH = gedeeltelijke update; de backend zet alleen wat we sturen
      const resultaat = nieuw ? await createAsset(gegevens) : await updateAsset(apparaat._id, gegevens)
      onOpgeslagen?.(resultaat)
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel={nieuw ? 'Nieuw apparaat' : 'Apparaat bewerken'}
      onSluit={onSluit}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="submit" form="apparaat-form" className="btn btn--primair" disabled={bezig}>
            {bezig ? 'Opslaan…' : nieuw ? 'Toevoegen' : 'Opslaan'}
          </button>
        </>
      )}
    >
      {({ sluit }) => (
        <form id="apparaat-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          <label className="veld">
            <span className="veld__label">Naam</span>
            <input className="invoer" name="name" value={form.name} onChange={wijzig} required placeholder="Bijv. CV-ketel" />
          </label>
          <div className="veld">
            <span className="veld__label">
              Ruimtes <small>{locaties.length > 1 ? `${locaties.length} gekozen` : 'meerdere mag'}</small>
            </span>
            <RuimteVelden ruimtes={ruimtes} gekozen={locaties} onChange={setLocaties} />
          </div>
          <KeuzeVeld label="Categorie" opties={categorieen} waarde={form.category} onChange={(category) => setForm({ ...form, category })} />

          <MeerDetails
            samenvatting="merk, model, links, specificaties"
            open={!nieuw && Boolean(form.brand || form.model || form.installedAt || specs.length || links.length)}
          >
            <fieldset className="veldgroep">
              <legend className="veldgroep__titel">Details</legend>
              <div className="velden__rij">
                <label className="veld">
                  <span className="veld__label">Merk</span>
                  <input className="invoer" name="brand" value={form.brand} onChange={wijzig} />
                </label>
                <label className="veld">
                  <span className="veld__label">Model</span>
                  <input className="invoer" name="model" value={form.model} onChange={wijzig} />
                </label>
              </div>
              <label className="veld">
                <span className="veld__label">Geplaatst op</span>
                <input className="invoer" type="date" name="installedAt" value={form.installedAt} onChange={wijzig} />
              </label>
            </fieldset>

            <fieldset className="veldgroep">
              <legend className="veldgroep__titel">Handleiding en links</legend>
              <LinksVelden links={links} onChange={setLinks} />
            </fieldset>

            <fieldset className="veldgroep">
              <legend className="veldgroep__titel">Specificaties</legend>
              <SpecsVelden rijen={specs} onChange={setSpecs} onderwerpen={onderwerpen} />
            </fieldset>
          </MeerDetails>

          {fout && <p className="formfout">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default ApparaatSheet
