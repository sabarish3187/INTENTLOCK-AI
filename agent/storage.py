import sqlite3
import hashlib
import secrets
from pathlib import Path

DB_PATH = str(Path(__file__).resolve().parent / "app_data.db")


def connect():
    return sqlite3.connect(DB_PATH)


def init():

    with connect() as conn:

        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL
            )
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)


def hash_password(password, salt):

    return hashlib.pbkdf2_hmac(
        "sha256",
        password.encode(),
        salt.encode(),
        200000
    ).hex()


def add_user(username, password):

    salt = secrets.token_hex(16)

    password_hash = hash_password(
        password,
        salt
    )

    with connect() as conn:

        conn.execute("""
            INSERT INTO users
            (username, password_hash, salt)
            VALUES (?, ?, ?)
        """, (
            username,
            password_hash,
            salt
        ))


def check_user(username, password):

    with connect() as conn:

        user = conn.execute("""
            SELECT password_hash, salt
            FROM users
            WHERE username = ?
        """, (username,)).fetchone()

    if not user:
        return False

    stored_hash, salt = user

    return secrets.compare_digest(
        stored_hash,
        hash_password(password, salt)
    )


def save_document(username, content):

    with connect() as conn:

        cursor = conn.execute("""
            INSERT INTO documents
            (username, content)
            VALUES (?, ?)
        """, (
            username,
            content
        ))

        return cursor.lastrowid


def get_documents(username):

    with connect() as conn:

        return conn.execute("""
            SELECT id, content, created_at
            FROM documents
            WHERE username = ?
            ORDER BY id DESC
        """, (username,)).fetchall()
