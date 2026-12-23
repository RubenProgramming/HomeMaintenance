import { useState } from 'react'
import { bestandUrl } from './api'
import Sheet from '../../ui/Sheet'
import './LogFotos.css'

// Foto's bij een logregel: kleine voorbeelden; tik er een aan om ze groot te zien.
// fotos: fileId's (log.attachments)
function LogFotos({ fotos }) {
  const [open, setOpen] = useState(null) // index van de foto die je groot bekijkt

  return (
    <>
      <span className="logfotos">
        {fotos.map((id, i) => (
          <button key={id} type="button" className="logfotos__knop" aria-label={`Foto ${i + 1} bekijken`} onClick={() => setOpen(i)}>
            <img src={bestandUrl(id)} alt="" loading="lazy" />
          </button>
        ))}
      </span>
      {open !== null && (
        <Sheet titel={fotos.length > 1 ? `Foto's (${fotos.length})` : 'Foto'} onSluit={() => setOpen(null)} vol focusVeld={false}>
          <div className="logfotos__groot">
            {/* De aangetikte eerst, daarna de rest in volgorde */}
            {[...fotos.slice(open), ...fotos.slice(0, open)].map((id) => (
              <img key={id} src={bestandUrl(id)} alt="" />
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}

export default LogFotos
