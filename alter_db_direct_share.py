import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.environ.get('DATABASE_URL')
conn = psycopg2.connect(DATABASE_URL)

with conn.cursor() as cursor:
    cursor.execute("DROP TABLE IF EXISTS shared_files CASCADE;")
    
    # Create new shared_files table
    cursor.execute("""
        CREATE TABLE shared_files (
            id SERIAL PRIMARY KEY,
            share_id UUID UNIQUE NOT NULL,
            file_id INTEGER REFERENCES files(id) ON DELETE CASCADE,
            salt_id TEXT NOT NULL,
            encrypted_aes_key TEXT NOT NULL,
            expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
    """)

conn.commit()
print("Successfully updated database schema for direct sharing.")
