import { useState } from 'react'
import { LinkIcon, PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { hostnaam, schoneLinks } from '../utils/links'

// Links bij een taak bewerken (handleiding, instructievideo, onderdeel bestellen, ...).
// Bewaart zelf geen state: de ouder geeft "links" mee ([{ url, label }]) en krijgt via onChange
// de nieuwe lijst terug. Lege regels laat het formulier bij opslaan weg.
function LinksVelden({ links, onChange }) {
  // Rijen waarbij je op "Naam geven" tikte
  const [naamOpen, setNaamOpen] = useState(() => new Set())
  function wijzig(index, veld, waarde) {
    onChange(links.map((link, i) => (i === index ? { ...link, [veld]: waarde } : link)))
  }

  return (
    <div className="links-velden">
      {links.map((link, index) => (
        <div className="links-velden__rij" key={index}>
          <LinkIcon className="links-velden__icoon" aria-hidden />
          <div className="links-velden__invoer">
            <input
              className="invoer"
              // Geen type="url": dan weigert de browser "youtube.com/…" zonder https://.
              // inputMode geeft op je telefoon wel het toetsenbord met / en .com; https:// zet de app er zelf voor.
              type="text"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              placeholder="https://…"
              aria-label="Adres van de link"
              value={link.url}
              onChange={(e) => wijzig(index, 'url', e.target.value)}
            />
            {/* Naam is optioneel: zonder naam toont de app het domein (hostnaam) */}
            {link.label !== '' || naamOpen.has(index) ? (
              <input
                className="invoer"
                placeholder={link.url.trim() ? hostnaam(schoneLinks([link])[0]?.url ?? link.url) : 'Naam, bijv. Handleiding'}
                aria-label="Naam van de link"
                value={link.label}
                autoFocus={naamOpen.has(index) && link.label === ''}
                onChange={(e) => wijzig(index, 'label', e.target.value)}
              />
            ) : (
              link.url.trim() && (
                <button type="button" className="link-knop links-velden__naam" onClick={() => setNaamOpen(new Set(naamOpen).add(index))}>
                  Naam geven <span className="zwak-tekst">(nu: {hostnaam(schoneLinks([link])[0]?.url ?? link.url)})</span>
                </button>
              )
            )}
          </div>
          <button
            type="button"
            className="btn btn--stil btn--icoon"
            onClick={() => {
              setNaamOpen(new Set())
              onChange(links.filter((_, i) => i !== index))
            }}
            aria-label="Link verwijderen"
          >
            <XMarkIcon aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn--stil links-velden__toevoegen" onClick={() => onChange([...links, { url: '', label: '' }])}>
        <PlusIcon aria-hidden />
        Link toevoegen
      </button>
    </div>
  )
}

export default LinksVelden
