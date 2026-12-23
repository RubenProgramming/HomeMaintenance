import { useContext } from 'react'
import { vanWie } from '../utils/huishouden'
import { AppContext } from './appContext'
import { Label } from './Rij'

// Labeltje in een lijst: "Gedeeld" of "Van Anna". Niets als het alleen van jou is.
function VanWie({ ding }) {
  const { huishouden } = useContext(AppContext)
  const { label } = vanWie(ding, huishouden)
  return label && <Label>{label}</Label>
}

export default VanWie
