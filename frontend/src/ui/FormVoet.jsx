// De twee knoppen onder elk formulier: links Annuleren, rechts wat er gebeurt.
// Vaste woorden: iets nieuws = "Toevoegen", iets bestaands = "Opslaan".
// - form: id van het formulier dat de knop verstuurt, of onKnop als er geen formulier is
// - bezig: knop uit, met bezigTekst erin. uit: knop uit om een andere reden
function FormVoet({ sluit, form, onKnop, knop = 'Opslaan', bezigTekst = 'Opslaan…', bezig = false, uit = false, gevaar = false }) {
  return (
    <>
      <button type="button" className="btn" onClick={sluit}>Annuleren</button>
      <button
        type={form ? 'submit' : 'button'}
        form={form}
        onClick={onKnop}
        className={`btn ${gevaar ? 'btn--gevaar' : 'btn--primair'}`}
        disabled={bezig || uit}
      >
        {bezig ? bezigTekst : knop}
      </button>
    </>
  )
}

export default FormVoet
