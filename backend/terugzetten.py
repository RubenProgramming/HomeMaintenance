"""Een back-up terugzetten in de database van MONGO_URL.

    python terugzetten.py mijn-huis-2026-12-23.zip             alleen controleren, verandert niets
    python terugzetten.py mijn-huis-2026-12-23.zip --vervang   alles in de database vervangen

Bij --vervang komt wat er nu in de database staat eerst in een eigen back-up, naast het bestand.
Zie docs/live-zetten.md, "Back-up".
"""
import argparse
import sys
from datetime import datetime
from pathlib import Path

from kern import backup


def main(argumenten=None, db=None) -> int:
    parser = argparse.ArgumentParser(description="Een back-up van Mijn huis terugzetten.")
    parser.add_argument("bestand", type=Path)
    parser.add_argument("--vervang", action="store_true", help="vervang alles in de database door de back-up")
    keuze = parser.parse_args(argumenten)

    if not keuze.bestand.is_file():
        print(f"Bestand niet gevonden: {keuze.bestand}")
        return 1
    try:
        overzicht = backup.controleer(keuze.bestand)
    except backup.BackupFout as fout:
        print(f"Er is niets veranderd. {fout}")
        return 1

    print(f"Back-up van {overzicht['gemaakt'][:16].replace('T', ' ')} UTC, compleet:")
    for naam, aantal in overzicht["aantallen"].items():
        print(f"  {naam}: {aantal}")
    if not keuze.vervang:
        print("Er is niets veranderd. Voeg --vervang toe om deze back-up terug te zetten.")
        return 0

    if db is None:
        from kern.database import db  # pas hier: controleren kan ook zonder database

    vorige = keuze.bestand.resolve().with_name(f"voor-terugzetten-{datetime.now():%Y-%m-%d-%H%M%S}.zip")
    with open(vorige, "wb") as uit:
        for deel in backup.maak(db):
            uit.write(deel)
    backup.controleer(vorige)
    print(f"Wat er nu in de database staat, is bewaard in {vorige.name}.")

    try:
        backup.zet_terug(db, keuze.bestand)
    except Exception as fout:
        print(f"Terugzetten is misgegaan: {fout}")
        print(f"De database is nu niet compleet. Probeer het opnieuw, of zet {vorige.name} terug.")
        return 1
    print("De back-up is teruggezet. Start de backend opnieuw.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
