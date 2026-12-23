from bson import ObjectId
from fastapi import HTTPException


def parse_object_id(value: str, name: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=422, detail=f"Ongeldig {name}")
    return ObjectId(value)


def find_or_404(collection, query: dict, detail: str) -> dict:
    doc = collection.find_one(query)
    if doc is None:
        raise HTTPException(status_code=404, detail=detail)
    return doc
