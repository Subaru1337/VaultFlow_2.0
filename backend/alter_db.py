import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.environ.get('DATABASE_URL')
conn = psycopg2.connect(DATABASE_URL)
with conn.cursor() as cursor:
    cursor.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;")
conn.commit()
print("Successfully added totp_secret column to the users table.")
