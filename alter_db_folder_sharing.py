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
        print("Creating 'shared_folders' table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS shared_folders (
                id SERIAL PRIMARY KEY,
                folder_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
                owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                recipient_email VARCHAR(255) NOT NULL,
                folder_name VARCHAR(255) NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            )
        """)

        print("Creating 'shared_folder_links' table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS shared_folder_links (
                share_id VARCHAR(255) PRIMARY KEY,
                folder_name VARCHAR(255) NOT NULL,
                expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            )
        """)

        print("Creating 'shared_folder_link_files' table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS shared_folder_link_files (
                id SERIAL PRIMARY KEY,
                share_id VARCHAR(255) REFERENCES shared_folder_links(share_id) ON DELETE CASCADE,
                file_id INTEGER REFERENCES files(id) ON DELETE CASCADE,
                salt_id TEXT NOT NULL,
                encrypted_aes_key TEXT NOT NULL
            )
        """)
        print("Done!")

except Exception as e:
    print(f"Error during migration: {e}")
finally:
    if 'conn' in locals():
        conn.close()
