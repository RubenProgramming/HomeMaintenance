"""Hulp voor de leesfuncties van modules (modules/<naam>/lezen.py), die de AI-agent straks gebruikt.

In de database staan bedragen in centen en datums als tijdstip. Naar buiten gaan euro's en gewone
datums: dan hoeft niemand om te rekenen, en kan daar ook niets bij misgaan.
"""
from kern.datum import als_dag


def euro(centen: int | None) -> float | None:
    return None if centen is None else round(centen / 100, 2)


def datum(waarde) -> str | None:
    dag = als_dag(waarde)
    return dag.isoformat() if dag else None
