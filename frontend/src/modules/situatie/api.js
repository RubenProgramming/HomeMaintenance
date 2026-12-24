// Aanroepen naar backend/modules/situatie. Allebei geven ze:
// { relation, bond, askPartner, partnerIncome, partnerAssets, home, homeKnown, rent, rentKnown }. Bedragen in centen.
import { verzoek } from '../../api'

export const getSituatie = () => verzoek('/situation')
// Alleen wat verandert; null = leeg, of wat er al in de app staat
export const updateSituatie = (wijziging) => verzoek('/situation', { methode: 'PATCH', body: wijziging })
