import {
  ArrowTopRightOnSquareIcon,
  CheckCircleIcon,
  ForwardIcon,
  PencilSquareIcon,
  TrashIcon,
} from '@heroicons/react/20/solid'

// Het ⋯-menu van een taak, overal hetzelfde: op een rij (TaakRij) en op de kaart "Volgende klus" (KlusKaart).
// - acties: uit useTaakActies
// - onVerwijder: eigen afhandeling (een rij klapt eerst dicht), anders acties.verwijderen
// - onApparaat: optioneel, geeft de regel "Naar apparaat"
export function taakMenu({ taak, apparaat, acties, onVerwijder, onApparaat }) {
  return [
    { label: 'Klaar, met kosten…', icoon: CheckCircleIcon, onKies: () => acties.details(taak) },
    { label: 'Uitstellen…', icoon: ForwardIcon, onKies: () => acties.uitstellen(taak) },
    { label: 'Taak bewerken', icoon: PencilSquareIcon, onKies: () => acties.bewerken(taak, apparaat) },
    onApparaat && { label: 'Naar apparaat', icoon: ArrowTopRightOnSquareIcon, onKies: onApparaat },
    { label: 'Verwijderen', icoon: TrashIcon, onKies: onVerwijder ?? (() => acties.verwijderen(taak)) },
  ].filter(Boolean)
}
