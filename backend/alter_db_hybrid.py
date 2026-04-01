import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.environ.get('DATABASE_URL')
conn = psycopg2.connect(DATABASE_URL)

with conn.cursor() as cursor:
    # Add RSA columns to users table
    cursor.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS rsa_public_key TEXT;")
    cursor.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS rsa_private_key_enc TEXT;")
    
    # Add AES key column to files table
    cursor.execute("ALTER TABLE files ADD COLUMN IF NOT EXISTS encrypted_aes_key TEXT;")
    
    # Create shared_access table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS shared_access (
            id SERIAL PRIMARY KEY,
            file_id INTEGER REFERENCES files(id) ON DELETE CASCADE,
            recipient_email TEXT NOT NULL,
            encrypted_aes_key TEXT NOT NULL,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
    """)

conn.commit()
print("Successfully updated database schema for hybrid encryption.")
