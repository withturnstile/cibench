"""Small smoke workloads for validating the measurement harness."""
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import sys
import unittest

DATABASE = Path(__file__).parent / ".pilot.sqlite3"


def key_for(index):
    return f"item-{index:06}"


def prepare():
    if os.environ.get("CIBENCH_MODE") == "prepared":
        if not DATABASE.is_file():
            raise FileNotFoundError("Prepare or restore the seeded database before this run.")
        return
    DATABASE.unlink(missing_ok=True)
    with closing(sqlite3.connect(DATABASE)) as connection, connection:
        connection.execute("CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT, stock INTEGER)")
        connection.executemany(
            "INSERT INTO items VALUES (?, ?, ?)",
            ((index, key_for(index), index % 25) for index in range(100_000)),
        )
        connection.execute("CREATE INDEX items_by_name ON items (name)")


class UnitTests(unittest.TestCase):
    def test_key_format(self):
        self.assertEqual(key_for(0), "item-000000")
        self.assertEqual(key_for(12_345), "item-012345")


class IntegrationTests(unittest.TestCase):
    def test_read_and_rollback(self):
        with closing(sqlite3.connect(DATABASE, isolation_level=None)) as connection:
            count, = connection.execute("SELECT count(*) FROM items").fetchone()
            self.assertEqual(count, 100_000)
            target = key_for(99_999)
            connection.execute("BEGIN")
            connection.execute("UPDATE items SET stock = 0 WHERE name = ?", (target,))
            stock, = connection.execute("SELECT stock FROM items WHERE name = ?", (target,)).fetchone()
            self.assertEqual(stock, 0)
            connection.execute("ROLLBACK")
            stock, = connection.execute("SELECT stock FROM items WHERE name = ?", (target,)).fetchone()
            self.assertEqual(stock, 24)


if __name__ == "__main__":
    if sys.argv[1:] == ["prepare"]:
        prepare()
    elif sys.argv[1:] == ["cleanup"]:
        DATABASE.unlink(missing_ok=True)
    else:
        sys.exit("Expected prepare or cleanup")
