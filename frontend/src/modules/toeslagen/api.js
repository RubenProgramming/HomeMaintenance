// Aanroepen naar backend/modules/toeslagen. Allebei geven ze het hele jaar terug, opnieuw uitgerekend:
// { year, years, situation, benefits, monthly, openMonthly, applyUntil, calculator }. Bedragen in centen.
import { verzoek } from '../../api'

// Zonder jaar: dit jaar
export const getToeslagen = (jaar) => verzoek(`/benefits${jaar ? `?year=${jaar}` : ''}`)
// { status: 'done' | 'dismissed' | null, received }
export const zetStatus = (jaar, soort, keuze) => verzoek(`/benefits/${jaar}/${soort}`, { methode: 'PUT', body: keuze })
