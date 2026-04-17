import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.environ.get('DATABASE_URL')
if not DATABASE_URL:
    raise RuntimeError("FATAL ERROR: DATABASE_URL is not set.")

try:
    conn = psycopg2.connect(DATABASE_URL)
    conn.autocommit = True
    with conn.cursor() as cursor:
        print("Checking/creating 'folders' table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS folders (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            )
        """)
        
        print("Checking/creating 'folder_files' table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS folder_files (
                id SERIAL PRIMARY KEY,
                folder_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
                file_id INTEGER REFERENCES files(id) ON DELETE CASCADE,
                added_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(folder_id, file_id)
            )
        """)
        print("Done!")

except Exception as e:
    print(f"Error during migration: {e}")
finally:
    if 'conn' in locals():
        conn.close()
