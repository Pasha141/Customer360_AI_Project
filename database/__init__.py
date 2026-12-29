"""SQLite database package for Customer360."""

from database.connection import get_connection
from database.operations import DatabaseOperations
from database.schema import create_tables, drop_tables

__all__ = [
    "DatabaseOperations",
    "create_tables",
    "drop_tables",
    "get_connection",
]
