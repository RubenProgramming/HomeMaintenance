// Aanroepen naar backend/modules/toeslagen. Alles geeft het hele jaar terug, opnieuw uitgerekend:
// { year, years, situation, benefits, monthly, openMonthly, applyUntil, calculator }. Bedragen in centen.
import { verzoek } from '../../api'

// Zonder jaar: dit jaar
export const getToeslagen = (jaar) => verzoek(`/benefits${jaar ? `?year=${jaar}` : ''}`)
// Alles wat je zelf invult; null = wat er al in de app staat
export const zetSituatie = (jaar, situatie) => verzoek(`/benefits/${jaar}`, { methode: 'PUT', body: situatie })
// { status: 'done' | 'dismissed' | null, received }
export const zetStatus = (jaar, soort, keuze) => verzoek(`/benefits/${jaar}/${soort}`, { methode: 'PUT', body: keuze })
