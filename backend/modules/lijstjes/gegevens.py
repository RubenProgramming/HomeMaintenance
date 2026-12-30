"""De verzameling van Lijstjes. De taken staan in de lijst zelf: ze horen nergens anders bij, en deel je een
lijst (kern/delen.py), dan gaan ze vanzelf mee."""
from kern.database import db
from kern.huishouden import EIGENAAR, EigenVerzameling

todo_lists_col = EigenVerzameling(db["todo_lists"], persoonlijk=True)

TODO_LISTS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["name", "order", "items"],
        "properties": {
            "name": {"bsonType": "string", "minLength": 1},
            "main": {"bsonType": "bool"},  # de algemene lijst: iedereen heeft er één, en die blijft
            "order": {"bsonType": ["int", "long"]},
            "sort": {"enum": ["newest", "oldest", "alphabet"]},  # niet ingevuld = newest
            "items": {
                "bsonType": "array",
                "items": {
                    "bsonType": "object",
                    "required": ["id", "title", "doneAt"],
                    "properties": {
                        "id": {"bsonType": "string"},
                        "title": {"bsonType": "string", "minLength": 1},
                        "dueDate": {"bsonType": ["date", "null"]},
                        "notes": {"bsonType": ["string", "null"]},
                        "doneAt": {"bsonType": ["date", "null"]},  # leeg = nog te doen
                        "steps": {
                            "bsonType": "array",
                            "items": {
                                "bsonType": "object",
                                "required": ["id", "title", "done"],
                                "properties": {
                                    "id": {"bsonType": "string"},
                                    "title": {"bsonType": "string", "minLength": 1},
                                    "done": {"bsonType": "bool"},
                                },
                            },
                        },
                    },
                },
            },
        },
    }
}
SCHEMAS = {"todo_lists": TODO_LISTS_SCHEMA}


def klaarzetten() -> None:
    todo_lists_col.ruw.create_index(EIGENAAR, unique=True, partialFilterExpression={"main": True}, name="een_algemene_lijst")
