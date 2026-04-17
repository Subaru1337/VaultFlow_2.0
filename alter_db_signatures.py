import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.environ.get('DATABASE_URL')
conn = psycopg2.connect(DATABASE_URL)

with conn.cursor() as cursor:
    print("Adding public_key_signature to users table...")
    cursor.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS public_key_signature TEXT;")
    
conn.commit()
print("Successfully updated database schema with public_key_signature.")
