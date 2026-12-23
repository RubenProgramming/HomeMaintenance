"""De bedragen, grenzen en percentages van de toeslagen per jaar, in centen. Elk najaar komt er een jaar bij:
zoek ze op bij de bronnen, en laat tests/test_toeslagen.py de rekenvoorbeelden van dat jaar narekenen.
"""
from datetime import date

from kern.jaarregels import Jaarregel

NAGEKEKEN = date(2026, 12, 23)
VERMOGENSGRENZEN = "https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/berichten/nieuws/toeslagen/lagere-vermogensgrenzen-zorgtoeslag-kindgebonden-budget-vanaf-1-januari-2027"
HUURTOESLAG = (
    "https://www.volkshuisvestingnederland.nl/onderwerpen/huren-en-wonen/huurtoeslag/werking-en-berekening-huurtoeslag",
    "https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/huurtoeslag-verandert-vanaf-2026",
)

# single = zonder toeslagpartner, partner = met. Bij de huur: single = alleen, more = met meer personen.
JAARREGELS = (
    Jaarregel("zorgtoeslag", 2026, {
        "premium": 211_900, "threshold": 2_973_600, "taperPct": 13.73,
        "normPct": {"single": 1.912, "partner": 4.289}, "maxAssets": {"single": 14_601_100, "partner": 18_463_300},
    }, ("https://zoek.officielebekendmakingen.nl/stb-2025-412.html", VERMOGENSGRENZEN), NAGEKEKEN),
    Jaarregel("zorgtoeslag", 2027, {
        "premium": 228_600, "threshold": 3_091_000, "taperPct": 13.76,
        "normPct": {"single": 1.930, "partner": 4.307}, "maxAssets": {"single": 11_912_200, "partner": 15_874_800},
    }, ("https://www.zorgwijzer.nl/zorgverzekering-2027/zorgtoeslag-2027-is-bekend-bereken-hier-hoeveel-je-per-maand-krijgt", VERMOGENSGRENZEN), NAGEKEKEN),
    Jaarregel("kindgebonden_budget", 2026, {
        "child": 258_000, "extra12": 72_400, "extra16": 96_400, "singleParent": 341_600, "taperPct": 7.60,
        "threshold": {"single": 2_973_600, "partner": 3_914_100}, "maxAssets": {"single": 14_601_100, "partner": 18_463_300},
    }, ("https://wetten.overheid.nl/BWBR0022751/2027-01-01", VERMOGENSGRENZEN), NAGEKEKEN),
    Jaarregel("kindgebonden_budget", 2027, {
        "child": 271_600, "extra12": 74_300, "extra16": 99_000, "singleParent": 350_500, "taperPct": 8.05,
        "threshold": {"single": 3_091_000, "partner": 4_056_000}, "maxAssets": {"single": 11_912_200, "partner": 15_874_800},
    }, ("https://zoek.officielebekendmakingen.nl/stcrt-2026-43045.html", "https://wetten.overheid.nl/BWBR0022751/2027-01-01", VERMOGENSGRENZEN), NAGEKEKEN),
    Jaarregel("huurtoeslag", 2026, {
        "base": {"single": 20_252, "more": 20_071}, "quality": 49_820, "cap": {"upTo2": 71_302, "from3": 76_414}, "maxRent": 93_293,
        "threshold": {"single": 2_342_500, "more": 3_150_000}, "taperPct": {"single": 27, "more": 22},
        "maxAssets": {"single": 3_847_900, "partner": 7_695_800},
    }, HUURTOESLAG, NAGEKEKEN),
    Jaarregel("huurtoeslag", 2027, {
        "base": {"single": 21_270, "more": 21_089}, "quality": 51_714, "cap": {"upTo2": 74_012, "from3": 79_318}, "maxRent": 95_971,
        "threshold": {"single": 2_415_000, "more": 3_247_500}, "taperPct": {"single": 27, "more": 22},
        "maxAssets": {"single": 3_948_000, "partner": 7_896_000},
    }, HUURTOESLAG, NAGEKEKEN),
)
