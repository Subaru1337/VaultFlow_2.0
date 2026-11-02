import os
import psycopg2
import bcrypt
import uuid
from datetime import datetime, timedelta, timezone
from flask import Flask, request, session, jsonify, Response, send_file
import io
import base64
import pyotp
import qrcode
import re
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity, get_jwt
import redis as redis_lib
from werkzeug.middleware.proxy_fix import ProxyFix
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.exceptions import RequestEntityTooLarge
from dotenv import load_dotenv
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization

# FIX: Load environment variables from the .env file
load_dotenv()

app = Flask(__name__)
flask_secret = os.environ.get("FLASK_SECRET_KEY")
if not flask_secret:
    raise RuntimeError("FATAL ERROR: FLASK_SECRET_KEY must be set in your .env file.")
app.secret_key = flask_secret

jwt_secret = os.environ.get("JWT_SECRET_KEY")
if not jwt_secret:
    raise RuntimeError("FATAL ERROR: JWT_SECRET_KEY must be set in your .env file.")
app.config["JWT_SECRET_KEY"] = jwt_secret

app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(hours=2)
app.config["JWT_BLOCKLIST_ENABLED"] = True
app.config["JWT_BLOCKLIST_TOKEN_CHECKS"] = ["access"]
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024  # 50 MB limit
jwt = JWTManager(app)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1)

@app.after_request
def set_security_headers(response):
    response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['X-XSS-Protection'] = '1; mode=block'
    return response

# Redis client — falls back to in-memory if REDIS_URL is not set or unreachable
REDIS_URL = os.environ.get("REDIS_URL")
redis_client = None

if REDIS_URL:
    try:
        redis_client = redis_lib.from_url(REDIS_URL, decode_responses=True)
        redis_client.ping()
        print("[Redis] Connected successfully.")
    except Exception as e:
        print(f"[Redis] WARNING: Could not connect to Redis ({e}). Blocklisting disabled and falling back to in-memory rate limiting.")
        redis_client = None
else:
    print("[Redis] No REDIS_URL configured. Falling back to in-memory rate limiting.")

@jwt.token_in_blocklist_loader
def check_if_token_revoked(jwt_header, jwt_payload):
    if redis_client is None:
        return False
    jti = jwt_payload["jti"]
    try:
        return redis_client.exists(f"blocklist:{jti}") > 0
    except Exception as e:
        print(f"[Redis] Error checking blocklist: {e}")
        return False

limiter = Limiter(
    get_remote_address,
    app=app,
    default_limits=["200 per day", "50 per hour"],
    storage_uri=REDIS_URL if redis_client is not None else "memory://",
    in_memory_fallback_enabled=True,
    swallow_errors=True
)

@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(e):
    return jsonify({"success": False, "message": "File is too large. Maximum allowed size is 50MB."}), 413

# LOAD SERVER SIGNING KEY
SERVER_KEY_PEM_RAW = os.environ.get("SERVER_SIGNING_PRIVATE_KEY_PEM", "")
if SERVER_KEY_PEM_RAW:
    SERVER_KEY_PEM = SERVER_KEY_PEM_RAW.replace('\\n', '\n').encode('utf-8')
    try:
        SERVER_PRIVATE_KEY = serialization.load_pem_private_key(SERVER_KEY_PEM, password=None)
    except Exception as e:
        print(f"Warning: Could not load SERVER_SIGNING_PRIVATE_KEY_PEM: {e}")
        SERVER_PRIVATE_KEY = None
else:
    SERVER_PRIVATE_KEY = None

# FIX: Use the correct environment variable name
DATABASE_URL = os.environ.get('DATABASE_URL')
if not DATABASE_URL:
    raise RuntimeError("FATAL ERROR: DATABASE_URL is not set in your .env file.")

try:
    conn = psycopg2.connect(DATABASE_URL)
except psycopg2.OperationalError as e:
    raise RuntimeError(f"FATAL ERROR: Could not connect to the database. Check your DATABASE_URL. Error: {e}")

def ensure_db_connection():
    """Reconnect to DB if the connection has been dropped (e.g. Supabase idle timeout)."""
    global conn
    try:
        if conn.closed:
            raise Exception("Connection is closed")
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
    except Exception:
        try:
            conn.close()
        except Exception:
            pass
        try:
            conn = psycopg2.connect(DATABASE_URL)
            print("[DB] Reconnected to database successfully.")
        except Exception as e:
            print(f"[DB] FATAL: Could not reconnect to database: {e}")

@app.before_request
def before_request_hook():
    ensure_db_connection()


def log_activity(user_id, action, details=None, cursor=None):
    try:
        if cursor is not None:
            # If a cursor is provided, use it without committing
            # (allows batch operations in transactions)
            cursor.execute(
                "INSERT INTO activity_logs (user_id, action, details) VALUES (%s, %s, %s)",
                (user_id, action, details)
            )
        else:
            # Legacy behavior: create a new cursor and commit
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO activity_logs (user_id, action, details) VALUES (%s, %s, %s)",
                    (user_id, action, details)
                )
            conn.commit()
    except Exception as e:
        if cursor is None:
            conn.rollback()
        print(f"Failed to log activity: {e}")

@app.route("/")
def index():
    return jsonify({"status": "VaultFlow API is running", "version": "2.0"}), 200

@app.route("/register", methods=["POST"])
@limiter.limit("5 per minute")
def register():
    try:
        email, password = request.form["email"], request.form["password"]
        salt_id = request.form.get("salt_id")
        rsa_public_key = request.form.get("rsa_public_key")
        rsa_private_key_enc = request.form.get("rsa_private_key_enc")
        
        if not salt_id or not rsa_public_key or not rsa_private_key_enc:
            return jsonify({"success": False, "message": "Missing encryption keys. Please try again."}), 400

        # Password validation: 8-64 chars, 1 symbol, 1 number, 1 capital, 1 small
        password_regex = r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,64}$"
        if not re.match(password_regex, password):
            return jsonify({"success": False, "message": "Password must be 8-64 characters and include at least one uppercase letter, one lowercase letter, one number, and one special character (@$!%*?&)."}), 400

        password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
        totp_secret = pyotp.random_base32()
        
        # Sign the rsa_public_key with the server's private key
        public_key_signature = None
        if SERVER_PRIVATE_KEY:
            from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
            signature_der = SERVER_PRIVATE_KEY.sign(
                rsa_public_key.encode('utf-8'),
                ec.ECDSA(hashes.SHA256())
            )
            r, s = decode_dss_signature(signature_der)
            raw_signature = r.to_bytes(32, byteorder='big') + s.to_bytes(32, byteorder='big')
            public_key_signature = base64.b64encode(raw_signature).decode('utf-8')
        
        # FIX: Use a 'with' block for robust cursor management
        with conn.cursor() as cursor:
            cursor.execute("INSERT INTO users (email, password_hash, salt_id, totp_secret, rsa_public_key, rsa_private_key_enc, public_key_signature) VALUES (%s, %s, %s, %s, %s, %s, %s)", (email, password_hash, salt_id, totp_secret, rsa_public_key, rsa_private_key_enc, public_key_signature))
        conn.commit()
        
        # Generate QR code for TOTP provisioning
        totp_uri = pyotp.totp.TOTP(totp_secret).provisioning_uri(name=email, issuer_name="VaultFlow")
        qr = qrcode.make(totp_uri)
        buffered = io.BytesIO()
        qr.save(buffered, format="PNG")
        qr_base64 = base64.b64encode(buffered.getvalue()).decode('utf-8')
        
        return jsonify({
            "success": True, 
            "message": "Registration successful! Please scan the QR code to set up Multi-Factor Authentication.", 
            "qr_code": qr_base64,
            "secret": totp_secret
        })
    except psycopg2.IntegrityError:
        conn.rollback()
        return jsonify({"success": False, "message": "Email already exists."}), 400
    except Exception as e:
        conn.rollback()
        print(f"Error in /register: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/login", methods=["POST"])
@limiter.limit("5 per minute")
def login():
    try:
        email, password = request.form["email"], request.form["password"]
        # FIX: Use a 'with' block for robust cursor management
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, password_hash, salt_id, totp_secret, rsa_private_key_enc, rsa_public_key FROM users WHERE email=%s", (email,))
            user = cursor.fetchone()
        
        if user:
            user_id, stored_hash, salt_id, totp_secret, rsa_private_key_enc, rsa_public_key = user
            if bcrypt.checkpw(password.encode('utf-8'), stored_hash.encode('utf-8')):
                if totp_secret is None:
                    # Legacy user without MFA secret
                    access_token = create_access_token(identity=str(user_id))
                    log_activity(user_id, "Account Login", "Logged in without MFA")
                    return jsonify({
                        "success": True, 
                        "access_token": access_token, 
                        "salt": salt_id, 
                        "rsa_private_key_enc": rsa_private_key_enc, 
                        "rsa_public_key": rsa_public_key
                    })
                else:
                    # Require MFA - don't generate JWT yet
                    session["mfa_user_id"] = user_id
                    session["mfa_email"] = email
                    return jsonify({"success": True, "require_mfa": True})
        
        return jsonify({"success": False, "message": "Invalid credentials."}), 401
    except Exception as e:
        conn.rollback()
        print(f"Error in /login: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/dashboard")
def dashboard():
    return jsonify({"message": "Use the Next.js frontend at your Vercel URL."}), 200

@app.route("/logout")
def logout():
    session.clear()
    return jsonify({"success": True, "message": "Logged out."}), 200

@app.route("/upload", methods=["POST"])
@jwt_required()
def upload_file():
    try:
        if 'file' not in request.files or 'filename' not in request.form: return jsonify({"success": False, "message": "Missing file or filename"}), 400
        user_id = get_jwt_identity()
        encrypted_file, original_filename = request.files['file'], request.form['filename']
        encrypted_aes_key = request.form.get('encrypted_aes_key')
        encrypted_data = encrypted_file.read()
        with conn.cursor() as cursor:
            cursor.execute("INSERT INTO files (user_id, original_filename, encrypted_data, encrypted_aes_key) VALUES (%s, %s, %s, %s)", (user_id, original_filename, encrypted_data, encrypted_aes_key))
        conn.commit()
        log_activity(user_id, "File Encrypted & Uploaded", f"Uploaded '{original_filename}'")
        return jsonify({"success": True, "message": "File uploaded successfully."})
    except Exception as e:
        conn.rollback()
        print(f"Error in /upload: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

import time

@app.route("/api/files/upload-chunk", methods=["POST"])
@jwt_required()
def upload_chunk():
    # Route-level size guard: 2MB chunk + multipart overhead
    if request.content_length and request.content_length > 4 * 1024 * 1024:
        return jsonify({"error": "Chunk too large"}), 413

    try:
        user_id = get_jwt_identity()

        # --- Stale part cleanup (files older than 1 hour) ---
        tmp_dir = "/tmp"
        now = time.time()
        for fname in os.listdir(tmp_dir):
            if fname.startswith("vaultflow_") and fname.endswith(".part"):
                fpath = os.path.join(tmp_dir, fname)
                try:
                    if now - os.path.getmtime(fpath) > 3600:
                        os.remove(fpath)
                except Exception:
                    pass

        # --- Parse fields ---
        upload_id   = request.form.get("uploadId")
        chunk_index = request.form.get("chunkIndex")
        total_chunks = request.form.get("totalChunks")
        chunk_file  = request.files.get("chunk")

        if not all([upload_id, chunk_index is not None, total_chunks, chunk_file]):
            return jsonify({"error": "Missing required fields"}), 400

        chunk_index  = int(chunk_index)
        total_chunks = int(total_chunks)

        # Sanitise upload_id to prevent path traversal
        import re as _re
        if not _re.match(r'^[0-9a-f\-]{36}$', upload_id):
            return jsonify({"error": "Invalid uploadId"}), 400

        # --- Save this chunk ---
        part_path = f"/tmp/vaultflow_{upload_id}_{chunk_index}.part"
        chunk_file.save(part_path)

        # --- Intermediate chunk: just acknowledge ---
        if chunk_index < total_chunks - 1:
            return jsonify({"received": chunk_index + 1, "total": total_chunks}), 200

        # --- Final chunk: assemble, insert, cleanup ---
        filename          = request.form.get("filename")
        encrypted_aes_key = request.form.get("encryptedAesKey")

        if not filename or not encrypted_aes_key:
            return jsonify({"error": "Missing filename or encryptedAesKey on final chunk"}), 400

        # Reassemble all parts in order
        assembled = bytearray()
        for i in range(total_chunks):
            p = f"/tmp/vaultflow_{upload_id}_{i}.part"
            with open(p, "rb") as f:
                assembled.extend(f.read())

        # Delete all part files
        for i in range(total_chunks):
            p = f"/tmp/vaultflow_{upload_id}_{i}.part"
            try:
                os.remove(p)
            except Exception:
                pass

        encrypted_data = bytes(assembled)

        with conn.cursor() as cursor:
            cursor.execute(
                "INSERT INTO files (user_id, original_filename, encrypted_data, encrypted_aes_key) VALUES (%s, %s, %s, %s) RETURNING id",
                (user_id, filename, encrypted_data, encrypted_aes_key)
            )
            new_file_id = cursor.fetchone()[0]
        conn.commit()

        log_activity(user_id, "File Encrypted & Uploaded", f"Uploaded '{filename}' (chunked)")
        return jsonify({"fileId": str(new_file_id), "filename": filename}), 200

    except Exception as e:
        conn.rollback()
        print(f"Error in /api/files/upload-chunk: {e}")
        return jsonify({"error": "An internal server error occurred."}), 500




@app.route("/api/files/keys/batch", methods=["POST"])
@jwt_required()
def get_file_keys_batch():
    """
    Return encrypted AES keys for a list of file IDs in one request.
    Caller must own the file OR have shared_access to it.
    Response: { "<file_id>": "<encrypted_aes_key_hex>", ... }
    """
    try:
        user_id = get_jwt_identity()
        file_ids = request.json.get("fileIds", []) if request.json else []

        if not file_ids or not isinstance(file_ids, list):
            return jsonify({"error": "fileIds must be a non-empty list"}), 400
        if len(file_ids) > 50:
            return jsonify({"error": "Maximum 50 file IDs per batch"}), 400

        # Validate that all IDs are integers to prevent injection
        try:
            file_ids = [int(fid) for fid in file_ids]
        except (ValueError, TypeError):
            return jsonify({"error": "All fileIds must be integers"}), 400

        with conn.cursor() as cursor:
            # Get caller's email for shared_access lookup
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            row = cursor.fetchone()
            if not row:
                return jsonify({"error": "User not found"}), 404
            email = row[0]

            # Owned files
            cursor.execute(
                "SELECT id, encrypted_aes_key FROM files WHERE id = ANY(%s) AND user_id = %s",
                (file_ids, user_id)
            )
            result = {str(r[0]): r[1] for r in cursor.fetchall()}

            # Shared files (only those not already found as owned)
            missing = [fid for fid in file_ids if str(fid) not in result]
            if missing:
                cursor.execute(
                    """
                    SELECT s.file_id, s.encrypted_aes_key
                    FROM shared_access s
                    WHERE s.file_id = ANY(%s) AND s.recipient_email = %s AND s.access_revoked = FALSE
                    """,
                    (missing, email)
                )
                for r in cursor.fetchall():
                    result[str(r[0])] = r[1]

        return jsonify(result), 200

    except Exception as e:
        print(f"Error in /api/files/keys/batch: {e}")
        return jsonify({"error": "An internal server error occurred."}), 500


@app.route("/files", methods=["GET"])
@jwt_required()
def list_files():
    try:
        user_id = get_jwt_identity()
        # Fetch email from DB as we no longer store it in session
        with conn.cursor() as cursor:
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            user_data = cursor.fetchone()
            if not user_data: return jsonify({"success": False, "message": "User not found"}), 404
            email = user_data[0]
        
        files = []
        with conn.cursor() as cursor:
            # 1. Owned files
            cursor.execute("SELECT id, original_filename, created_at, 'owned' as source FROM files WHERE user_id = %s AND is_deleted_by_owner = FALSE ORDER BY created_at DESC", (user_id,))
            for r in cursor.fetchall():
                iso_date = r[2].isoformat() + "Z" if r[2].tzinfo is None else r[2].isoformat()
                files.append({"id": r[0], "name": r[1], "date": iso_date, "source": r[3], "owner": email, "revoked": False})
            
            # 2. Files Shared With Me
            cursor.execute("""
                SELECT f.id, f.original_filename, s.created_at, 'shared' as source, u.email as owner
                FROM shared_access s 
                JOIN files f ON s.file_id = f.id 
                JOIN users u ON f.user_id = u.id
                WHERE s.recipient_email = %s AND s.access_revoked = FALSE
                ORDER BY s.created_at DESC
            """, (email,))
            for r in cursor.fetchall():
                iso_date = r[2].isoformat() + "Z" if r[2].tzinfo is None else r[2].isoformat()
                files.append({"id": r[0], "name": r[1], "date": iso_date, "source": r[3], "owner": r[4], "revoked": False})

            # 3. Files Shared By Me (Audit log)
            cursor.execute("""
                SELECT f.id, f.original_filename, s.created_at, 'shared_by_me' as source, s.recipient_email as owner, s.access_revoked
                FROM shared_access s 
                JOIN files f ON s.file_id = f.id 
                WHERE f.user_id = %s 
                ORDER BY s.created_at DESC
            """, (user_id,))
            for r in cursor.fetchall():
                iso_date = r[2].isoformat() + "Z" if r[2].tzinfo is None else r[2].isoformat()
                files.append({"id": r[0], "name": r[1], "date": iso_date, "source": r[3], "owner": r[4], "revoked": r[5]})
                
        return jsonify(files)
    except Exception as e:
        conn.rollback()
        print(f"Error in /files: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/download/<int:file_id>", methods=["GET"])
@jwt_required()
def download_file(file_id):
    try:
        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            # Fetch user email for shared access check
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            user_data = cursor.fetchone()
            if not user_data: return jsonify({"success": False, "message": "User not found"}), 404
            email = user_data[0]

            cursor.execute("SELECT encrypted_data, original_filename, encrypted_aes_key FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            file_data = cursor.fetchone()
            if file_data:
                encrypted_blob, original_filename, encrypted_aes_key = file_data
                log_activity(user_id, "File Decrypted & Downloaded", f"Downloaded file '{original_filename}'")
                
                resp = send_file(
                    io.BytesIO(bytes(encrypted_blob)),
                    mimetype='application/octet-stream',
                    as_attachment=True,
                    download_name=f"{original_filename}.enc",
                    conditional=False
                )
                resp.headers["X-Encrypted-AES-Key"] = encrypted_aes_key
                return resp
                
            cursor.execute("""
                SELECT f.encrypted_data, f.original_filename, s.encrypted_aes_key 
                FROM shared_access s 
                JOIN files f ON s.file_id = f.id 
                WHERE s.file_id = %s AND s.recipient_email = %s AND s.access_revoked = FALSE
            """, (file_id, email))
            shared_data = cursor.fetchone()
            if shared_data:
                encrypted_blob, original_filename, encrypted_aes_key = shared_data
                log_activity(user_id, "File Decrypted & Downloaded", f"Downloaded shared file '{original_filename}'")
                
                resp = send_file(
                    io.BytesIO(bytes(encrypted_blob)),
                    mimetype='application/octet-stream',
                    as_attachment=True,
                    download_name=f"{original_filename}.enc",
                    conditional=False
                )
                resp.headers["X-Encrypted-AES-Key"] = encrypted_aes_key
                return resp
        
        return jsonify({"success": False, "message": "File not found or permission denied"}), 404
    except Exception as e:
        conn.rollback()
        print(f"Error in /download: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/delete/<int:file_id>", methods=["DELETE"])
@jwt_required()
def delete_file(file_id):
    try:
        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            # 1. Try to fetch as owner
            cursor.execute("SELECT original_filename, is_deleted_by_owner FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            file_data = cursor.fetchone()
            
            if not file_data:
                # 2. Check if they are a shared recipient
                cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
                user_email = cursor.fetchone()[0]
                
                cursor.execute("SELECT f.original_filename FROM shared_access s JOIN files f ON s.file_id = f.id WHERE s.file_id = %s AND s.recipient_email = %s", (file_id, user_email))
                shared_data = cursor.fetchone()
                
                if shared_data:
                    # It's a shared file, mark access as revoked
                    cursor.execute("UPDATE shared_access SET access_revoked = TRUE WHERE file_id = %s AND recipient_email = %s", (file_id, user_email))
                    conn.commit()
                    log_activity(user_id, "Removed Shared Access", f"Removed access to shared file '{shared_data[0]}'")
                    return jsonify({"success": True, "message": "Removed shared access to file."})
                else:
                    return jsonify({"success": False, "message": "File not found or access denied."}), 404
                    
            if file_data[1]:
                return jsonify({"success": False, "message": "File not found or access denied."}), 404
            
            original_filename = file_data[0]

            cursor.execute("SELECT COUNT(*) FROM shared_access WHERE file_id = %s", (file_id,))
            share_count = cursor.fetchone()[0]
            
            cursor.execute("SELECT COUNT(*) FROM shared_folder_link_files WHERE file_id = %s", (file_id,))
            link_count = cursor.fetchone()[0]
            
            deleted_id = None
            if share_count > 0 or link_count > 0:
                cursor.execute("UPDATE files SET is_deleted_by_owner = TRUE WHERE id = %s AND user_id = %s RETURNING id", (file_id, user_id))
                deleted_id = cursor.fetchone()
                cursor.execute("DELETE FROM folder_files WHERE file_id = %s", (file_id,))
            else:
                cursor.execute("DELETE FROM files WHERE id = %s AND user_id = %s RETURNING id", (file_id, user_id))
                deleted_id = cursor.fetchone()
        conn.commit()
        if deleted_id: 
            log_activity(user_id, "File Deleted", f"Deleted file '{original_filename}'")
            return jsonify({"success": True, "message": "File deleted."})
        return jsonify({"success": False, "message": "File not found or permission denied."}), 404
    except Exception as e:
        conn.rollback()
        print(f"Error in /delete: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/public-key", methods=["GET"])
def get_public_key():
    email = request.args.get("email")
    if not email: return jsonify({"success": False, "message": "Email required"}), 400
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT rsa_public_key, public_key_signature FROM users WHERE email = %s", (email,))
            user = cursor.fetchone()
            if user and user[0]:
                return jsonify({"success": True, "public_key": user[0], "public_key_signature": user[1]})
        return jsonify({"success": False, "message": "User not found or has no public key."}), 404
    except Exception as e:
        print(f"Error in /public-key: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/create-share", methods=["POST"])
@jwt_required()
def create_share():
    try:
        file_id = request.form.get('file_id')
        recipient_email = request.form.get('recipient_email')
        encrypted_aes_key = request.form.get('encrypted_aes_key')
        
        if not file_id or not recipient_email or not encrypted_aes_key:
            return jsonify({"success": False, "message": "Missing required data for sharing."}), 400
            
        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, original_filename FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            file_record = cursor.fetchone()
            if not file_record:
                return jsonify({"success": False, "message": "File not found or permission denied."}), 404
            
            original_filename = file_record[1]
                
            cursor.execute("INSERT INTO shared_access (file_id, recipient_email, encrypted_aes_key) VALUES (%s, %s, %s)", (file_id, recipient_email, encrypted_aes_key))
            
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            sender_email = cursor.fetchone()[0]

            cursor.execute("SELECT id FROM users WHERE email = %s", (recipient_email,))
            recip_record = cursor.fetchone()
            if recip_record:
                cursor.execute(
                    "INSERT INTO activity_logs (user_id, action, details) VALUES (%s, %s, %s)",
                    (recip_record[0], "File Received", f"'{original_filename}' was shared with you by {sender_email}")
                )

        conn.commit()
        log_activity(user_id, "Internal Vault Share", f"Shared file '{original_filename}' with {recipient_email}")
        return jsonify({"success": True, "message": f"File shared securely with {recipient_email}!"})
    except Exception as e:
        conn.rollback()
        print(f"An error occurred in /create-share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/revoke-access", methods=["POST"])
@jwt_required()
def revoke_access():
    try:
        data = request.get_json()
        file_id = data.get('file_id')
        recipient_email = data.get('recipient_email')
        
        if not file_id or not recipient_email:
            return jsonify({"success": False, "message": "Missing file ID or recipient email."}), 400
            
        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            # Verify the caller is the owner of the file
            cursor.execute("SELECT original_filename FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            file_record = cursor.fetchone()
            if not file_record:
                return jsonify({"success": False, "message": "File not found or permission denied."}), 404
            
            original_filename = file_record[0]
            
            # Check if share exists and isn't already revoked
            cursor.execute("SELECT id FROM shared_access WHERE file_id = %s AND recipient_email = %s AND access_revoked = FALSE", (file_id, recipient_email))
            if not cursor.fetchone():
                return jsonify({"success": False, "message": "Active share not found for this user."}), 404
                
            # Revoke access
            cursor.execute("UPDATE shared_access SET access_revoked = TRUE WHERE file_id = %s AND recipient_email = %s", (file_id, recipient_email))
            
            # Log for the recipient
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            sender_email = cursor.fetchone()[0]
            
            cursor.execute("SELECT id FROM users WHERE email = %s", (recipient_email,))
            recip_record = cursor.fetchone()
            if recip_record:
                cursor.execute(
                    "INSERT INTO activity_logs (user_id, action, details) VALUES (%s, %s, %s)",
                    (recip_record[0], "Access Revoked by Owner", f"Your access to '{original_filename}' was revoked by {sender_email}")
                )
                
        conn.commit()
        log_activity(user_id, "Revoked Access", f"Revoked access to '{original_filename}' for {recipient_email}")
        return jsonify({"success": True, "message": "Access successfully revoked."})
        
    except Exception as e:
        conn.rollback()
        print(f"Error in /api/revoke-access: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/verify_mfa", methods=["POST"])
@limiter.limit("5 per minute")
def verify_mfa():
    try:
        if "mfa_user_id" not in session:
            return jsonify({"success": False, "message": "No active login attempt found."}), 400
            
        mfa_code = request.form.get("mfa_code")
        user_id = session["mfa_user_id"]
        
        with conn.cursor() as cursor:
            cursor.execute("SELECT totp_secret, salt_id, rsa_private_key_enc, rsa_public_key FROM users WHERE id=%s", (user_id,))
            user_data = cursor.fetchone()
            
        if user_data:
            totp_secret, salt_id, rsa_private_key_enc, rsa_public_key = user_data
            if totp_secret and pyotp.TOTP(totp_secret).verify(mfa_code):
                access_token = create_access_token(identity=str(user_id))
                log_activity(user_id, "Account Login", "Logged in securely via MFA")
                session.pop("mfa_user_id", None)
                session.pop("mfa_email", None)
                return jsonify({
                    "success": True, 
                    "access_token": access_token,
                    "salt": salt_id, 
                    "rsa_private_key_enc": rsa_private_key_enc, 
                    "rsa_public_key": rsa_public_key
                })
                
        return jsonify({"success": False, "message": "Invalid MFA code."}), 401
    except Exception as e:
        conn.rollback()
        print(f"Error in /verify_mfa: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/direct-share", methods=["POST"])
@jwt_required()
def direct_share():
    try:
        file_id = request.form.get('file_id')
        salt_id = request.form.get('salt_id')
        encrypted_aes_key = request.form.get('encrypted_aes_key')
        link_password = request.form.get('link_password') # Assuming this is the raw password for length check
        
        if not file_id or not salt_id or not encrypted_aes_key:
            return jsonify({"success": False, "message": "Missing required data for direct sharing."}), 400
            
        # Password validation for direct share: 5-10 chars
        if link_password and (len(link_password) < 5 or len(link_password) > 10):
             return jsonify({"success": False, "message": "Link password must be 5-10 characters long."}), 400

        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            # Verify file ownership
            cursor.execute("SELECT id, original_filename FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            file_record = cursor.fetchone()
            if not file_record:
                return jsonify({"success": False, "message": "File not found or permission denied."}), 404
            original_filename = file_record[1]
                
            share_id = str(uuid.uuid4())
            expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
            
            cursor.execute("INSERT INTO shared_files (share_id, file_id, salt_id, encrypted_aes_key, expires_at) VALUES (%s, %s, %s, %s, %s)", 
                           (share_id, file_id, salt_id, encrypted_aes_key, expires_at))
        conn.commit()
        
        log_activity(user_id, "5-Minute Direct Link Created", f"Generated ephemeral link for file '{original_filename}'")
        return jsonify({"success": True, "link_id": share_id, "message": "5-minute destructible link created successfully!"})
    except Exception as e:
        conn.rollback()
        print(f"An error occurred in /api/direct-share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500


@app.route("/api/share/<share_id>", methods=["GET"])
def get_share_data(share_id):
    try:
        with conn.cursor() as cursor:
            # First, clean up any expired links
            cursor.execute("DELETE FROM shared_files WHERE expires_at <= CURRENT_TIMESTAMP")
            conn.commit()
            
            # Destructive fetch: Delete the link immediately to ensure it's single-use
            cursor.execute("""
                DELETE FROM shared_files 
                WHERE share_id = %s
                RETURNING file_id, salt_id, encrypted_aes_key
            """, (share_id,))
            share_record = cursor.fetchone()
            
            if not share_record:
                return jsonify({"success": False, "message": "This secure link has expired or does not exist."}), 404
                
            file_id, salt_id, encrypted_aes_key = share_record
            
            # Fetch actual file data
            cursor.execute("SELECT encrypted_data, original_filename FROM files WHERE id = %s", (file_id,))
            file_record = cursor.fetchone()
            
            if not file_record:
                return jsonify({"success": False, "message": "The original file was deleted by the owner."}), 404
                
            encrypted_blob, original_filename = file_record
            return Response(
                bytes(encrypted_blob), 
                mimetype='application/octet-stream', 
                headers={
                    "Content-Disposition": f"attachment;filename={original_filename}.enc", 
                    "X-Share-Encrypted-AES-Key": encrypted_aes_key,
                    "X-Share-Salt-Id": salt_id,
                    "Access-Control-Expose-Headers": "X-Share-Encrypted-AES-Key, X-Share-Salt-Id"
                }
            )
    except Exception as e:
        conn.rollback()
        print(f"Error in /api/share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/logs", methods=["GET"])
@jwt_required()
def get_activity_logs():
    try:
        user_id = get_jwt_identity()
        logs = []
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, action, details, created_at FROM activity_logs WHERE user_id = %s ORDER BY created_at DESC", (user_id,))
            for r in cursor.fetchall():
                iso_date = r[3].isoformat() + "Z" if r[3].tzinfo is None else r[3].isoformat()
                logs.append({
                    "id": r[0],
                    "action": r[1],
                    "details": r[2],
                    "timestamp": iso_date
                })
        return jsonify(logs)
    except Exception as e:
        conn.rollback()
        print(f"Error in /logs: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/logout", methods=["POST"])
@jwt_required()
def api_logout():
    try:
        user_id = get_jwt_identity()
        jwt_payload = get_jwt()
        jti = jwt_payload.get("jti")
        exp = jwt_payload.get("exp")
        
        # Blocklist the token in Redis so it can never be reused
        if redis_client and jti and exp:
            try:
                ttl = int(exp - datetime.now(timezone.utc).timestamp())
                if ttl > 0:
                    redis_client.setex(f"blocklist:{jti}", ttl, "revoked")
            except Exception as e:
                print(f"[Redis] Error revoking token during logout: {e}")
        
        log_activity(user_id, "Account Logout", "Logged out securely")
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print(f"Error in /api/logout: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders", methods=["POST"])
@jwt_required()
def create_folder():
    try:
        user_id = get_jwt_identity()
        name = request.form.get('name')
        if not name:
            return jsonify({"success": False, "message": "Folder name is required."}), 400
        with conn.cursor() as cursor:
            cursor.execute("INSERT INTO folders (user_id, name) VALUES (%s, %s) RETURNING id", (user_id, name))
            folder_id = cursor.fetchone()[0]
        conn.commit()
        log_activity(user_id, "Folder Created", f"Created folder '{name}'")
        return jsonify({"success": True, "folder_id": folder_id, "message": f"Folder '{name}' created."})
    except Exception as e:
        conn.rollback()
        print(f"Error in POST /api/folders: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders", methods=["GET"])
@jwt_required()
def get_folders():
    try:
        user_id = get_jwt_identity()
        folders = []
        with conn.cursor() as cursor:
            # Own folders
            cursor.execute("""
                SELECT f.id, f.name, f.created_at, COUNT(ff.id) as file_count 
                FROM folders f 
                LEFT JOIN folder_files ff ON f.id = ff.folder_id 
                WHERE f.user_id = %s AND f.is_deleted_by_owner = FALSE
                GROUP BY f.id 
                ORDER BY f.created_at DESC
            """, (user_id,))
            for r in cursor.fetchall():
                iso_date = r[2].isoformat() + "Z" if r[2].tzinfo is None else r[2].isoformat()
                folders.append({"id": r[0], "name": r[1], "created_at": iso_date, "file_count": r[3], "shared": False})
            
            # Fetch user email
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            email = cursor.fetchone()[0]
            
            # Shared folders
            cursor.execute("""
                SELECT sf.folder_id, sf.folder_name, sf.created_at, 
                    (SELECT COUNT(*) FROM folder_files WHERE folder_id = sf.folder_id) as file_count,
                    u.email as owner_email
                FROM shared_folders sf
                JOIN users u ON sf.owner_id = u.id
                WHERE sf.recipient_email = %s
                ORDER BY sf.created_at DESC
            """, (email,))
            for r in cursor.fetchall():
                iso_date = r[2].isoformat() + "Z" if r[2].tzinfo is None else r[2].isoformat()
                folders.append({"id": r[0], "name": r[1], "created_at": iso_date, "file_count": r[3], "shared": True, "owner": r[4]})
        return jsonify(folders)
    except Exception as e:
        conn.rollback()
        print(f"Error in GET /api/folders: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders/<int:folder_id>", methods=["DELETE"])
@jwt_required()
def delete_folder(folder_id):
    try:
        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            cursor.execute("SELECT name, is_deleted_by_owner FROM folders WHERE id = %s AND user_id = %s", (folder_id, user_id))
            folder_data = cursor.fetchone()
            if not folder_data or folder_data[1]:
                return jsonify({"success": False, "message": "Folder not found."}), 404
            
            cursor.execute("SELECT COUNT(*) FROM shared_folders WHERE folder_id = %s", (folder_id,))
            share_count = cursor.fetchone()[0]
            
            if share_count > 0:
                cursor.execute("UPDATE folders SET is_deleted_by_owner = TRUE WHERE id = %s AND user_id = %s RETURNING name", (folder_id, user_id))
                deleted = cursor.fetchone()
            else:
                cursor.execute("DELETE FROM folders WHERE id = %s AND user_id = %s RETURNING name", (folder_id, user_id))
                deleted = cursor.fetchone()
        conn.commit()
        if deleted:
            log_activity(user_id, "Folder Deleted", f"Deleted folder '{deleted[0]}'")
            return jsonify({"success": True, "message": f"Folder '{deleted[0]}' deleted."})
        return jsonify({"success": False, "message": "Folder not found."}), 404
    except Exception as e:
        conn.rollback()
        print(f"Error in DELETE /api/folders: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders/<int:folder_id>/files", methods=["POST"])
@jwt_required()
@limiter.limit("50 per minute")
def add_files_to_folder(folder_id):
    try:
        user_id = get_jwt_identity()
        file_ids = request.json.get('file_ids', [])
        if not file_ids:
            return jsonify({"success": False, "message": "No files specified."}), 400
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, name FROM folders WHERE id = %s AND user_id = %s", (folder_id, user_id))
            folder = cursor.fetchone()
            if not folder:
                return jsonify({"success": False, "message": "Folder not found."}), 404
            
            # Enforce 10-file limit
            cursor.execute("SELECT COUNT(*) FROM folder_files WHERE folder_id = %s", (folder_id,))
            current_count = cursor.fetchone()[0]
            if current_count + len(file_ids) > 10:
                return jsonify({"success": False, "message": f"Folder limit is 10 files. Currently has {current_count}."}), 400
            
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            user_email = cursor.fetchone()[0]
            
            added_count = 0
            for fid in file_ids:
                cursor.execute("""
                    SELECT id FROM files WHERE id = %s AND user_id = %s
                    UNION
                    SELECT file_id FROM shared_access WHERE file_id = %s AND recipient_email = %s
                """, (fid, user_id, fid, user_email))
                if cursor.fetchone():
                    cursor.execute("INSERT INTO folder_files (folder_id, file_id) VALUES (%s, %s) ON CONFLICT DO NOTHING", (folder_id, fid))
                    added_count += 1
        conn.commit()
        log_activity(user_id, "Files Added to Folder", f"Added {added_count} file(s) to folder '{folder[1]}'")
        return jsonify({"success": True, "message": f"{added_count} file(s) added to folder."})
    except Exception as e:
        conn.rollback()
        print(f"Error in POST /api/folders/<id>/files: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders/<int:folder_id>/files", methods=["GET"])
@jwt_required()
def get_folder_files(folder_id):
    try:
        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            # Check ownership OR shared access
            cursor.execute("SELECT id FROM folders WHERE id = %s AND user_id = %s", (folder_id, user_id))
            is_owner = cursor.fetchone()
            
            if not is_owner:
                cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
                user_email = cursor.fetchone()[0]
                cursor.execute("SELECT id FROM shared_folders WHERE folder_id = %s AND recipient_email = %s", (folder_id, user_email))
                if not cursor.fetchone():
                    return jsonify({"success": False, "message": "Folder not found."}), 404
            
            # Fetch user email
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            email = cursor.fetchone()[0]
            
            files = []
            cursor.execute("""
                SELECT f.id, f.original_filename, f.created_at, 
                    CASE WHEN f.user_id = %s THEN 'owned' ELSE 'shared' END as source,
                    CASE WHEN f.user_id = %s THEN %s ELSE u.email END as owner
                FROM folder_files ff 
                JOIN files f ON ff.file_id = f.id 
                JOIN users u ON f.user_id = u.id
                WHERE ff.folder_id = %s AND (NOT f.is_deleted_by_owner OR f.user_id != %s)
                ORDER BY ff.added_at DESC
            """, (user_id, user_id, email, folder_id, user_id))
            for r in cursor.fetchall():
                iso_date = r[2].isoformat() + "Z" if r[2].tzinfo is None else r[2].isoformat()
                files.append({"id": r[0], "name": r[1], "date": iso_date, "source": r[3], "owner": r[4]})
        return jsonify(files)
    except Exception as e:
        conn.rollback()
        print(f"Error in GET /api/folders/<id>/files: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders/<int:folder_id>/files/<int:file_id>", methods=["DELETE"])
@jwt_required()
def remove_file_from_folder(folder_id, file_id):
    try:
        user_id = get_jwt_identity()
        with conn.cursor() as cursor:
            cursor.execute("SELECT id FROM folders WHERE id = %s AND user_id = %s", (folder_id, user_id))
            if not cursor.fetchone():
                return jsonify({"success": False, "message": "Folder not found."}), 404
            cursor.execute("DELETE FROM folder_files WHERE folder_id = %s AND file_id = %s RETURNING id", (folder_id, file_id))
            deleted = cursor.fetchone()
        conn.commit()
        if deleted:
            return jsonify({"success": True, "message": "File removed from folder."})
        return jsonify({"success": False, "message": "File not in folder."}), 404
    except Exception as e:
        conn.rollback()
        print(f"Error in DELETE /api/folders/<id>/files/<fid>: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders/<int:folder_id>/share", methods=["POST"])
@jwt_required()
def share_folder(folder_id):
    try:
        user_id = get_jwt_identity()
        recipient_email = request.json.get('recipient_email')
        file_keys = request.json.get('file_keys', [])  # [{file_id, encrypted_aes_key}]
        
        if not recipient_email or not file_keys:
            return jsonify({"success": False, "message": "Missing required data."}), 400
        
        with conn.cursor() as cursor:
            # Enforce ownership check to prevent privilege escalation loophole
            file_ids = [fk['file_id'] for fk in file_keys]
            if file_ids:
                format_strings = ','.join(['%s'] * len(file_ids))
                cursor.execute(f"SELECT COUNT(*) FROM files WHERE id IN ({format_strings}) AND user_id = %s", (*file_ids, user_id))
                owned_count = cursor.fetchone()[0]
                if owned_count != len(file_ids):
                    return jsonify({"success": False, "message": "Cannot share folder. It contains files you do not own."}), 403

            cursor.execute("SELECT id, name FROM folders WHERE id = %s AND user_id = %s", (folder_id, user_id))
            folder = cursor.fetchone()
            if not folder:
                return jsonify({"success": False, "message": "Folder not found."}), 404
            
            folder_name = folder[1]
            
            # Create shared_access for each file
            for fk in file_keys:
                cursor.execute(
                    "INSERT INTO shared_access (file_id, recipient_email, encrypted_aes_key) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                    (fk['file_id'], recipient_email, fk['encrypted_aes_key'])
                )
            
            # Create shared_folders record
            cursor.execute(
                "INSERT INTO shared_folders (folder_id, owner_id, recipient_email, folder_name) VALUES (%s, %s, %s, %s)",
                (folder_id, user_id, recipient_email, folder_name)
            )
            
            # Log for recipient
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            sender_email = cursor.fetchone()[0]
            cursor.execute("SELECT id FROM users WHERE email = %s", (recipient_email,))
            recip = cursor.fetchone()
            if recip:
                cursor.execute(
                    "INSERT INTO activity_logs (user_id, action, details) VALUES (%s, %s, %s)",
                    (recip[0], "Folder Received", f"Folder '{folder_name}' was shared with you by {sender_email}")
                )
        
        conn.commit()
        log_activity(user_id, "Folder Shared", f"Shared folder '{folder_name}' ({len(file_keys)} files) with {recipient_email}")
        return jsonify({"success": True, "message": f"Folder shared with {recipient_email}!"})
    except Exception as e:
        conn.rollback()
        print(f"Error in POST /api/folders/<id>/share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders/<int:folder_id>/direct-share", methods=["POST"])
@jwt_required()
def direct_share_folder(folder_id):
    try:
        user_id = get_jwt_identity()
        file_keys = request.json.get('file_keys', [])  # [{file_id, encrypted_aes_key, salt_id}]
        
        if not file_keys:
            return jsonify({"success": False, "message": "Missing required data."}), 400
        
        with conn.cursor() as cursor:
            # Enforce ownership check to prevent privilege escalation loophole
            file_ids = [fk['file_id'] for fk in file_keys]
            if file_ids:
                format_strings = ','.join(['%s'] * len(file_ids))
                cursor.execute(f"SELECT COUNT(*) FROM files WHERE id IN ({format_strings}) AND user_id = %s", (*file_ids, user_id))
                owned_count = cursor.fetchone()[0]
                if owned_count != len(file_ids):
                    return jsonify({"success": False, "message": "Cannot generate link. Folder contains files you do not own."}), 403

            cursor.execute("SELECT id, name FROM folders WHERE id = %s AND user_id = %s", (folder_id, user_id))
            folder = cursor.fetchone()
            if not folder:
                return jsonify({"success": False, "message": "Folder not found."}), 404
            
            folder_name = folder[1]
            share_id = str(uuid.uuid4())
            expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
            
            cursor.execute(
                "INSERT INTO shared_folder_links (share_id, folder_name, expires_at) VALUES (%s, %s, %s)",
                (share_id, folder_name, expires_at)
            )
            
            for fk in file_keys:
                cursor.execute(
                    "INSERT INTO shared_folder_link_files (share_id, file_id, salt_id, encrypted_aes_key) VALUES (%s, %s, %s, %s)",
                    (share_id, fk['file_id'], fk['salt_id'], fk['encrypted_aes_key'])
                )
        
        conn.commit()
        log_activity(user_id, "Folder Direct Link Created", f"Generated ephemeral link for folder '{folder_name}'")
        return jsonify({"success": True, "link_id": share_id, "message": "5-minute folder link created!"})
    except Exception as e:
        conn.rollback()
        print(f"Error in POST /api/folders/<id>/direct-share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folder-share/<share_id>", methods=["GET"])
def get_folder_share_data(share_id):
    try:
        with conn.cursor() as cursor:
            # Cleanup expired
            cursor.execute("DELETE FROM shared_folder_links WHERE expires_at <= CURRENT_TIMESTAMP")
            conn.commit()
            
            # Get the folder link (and lock it to prevent race conditions)
            cursor.execute("SELECT folder_name FROM shared_folder_links WHERE share_id = %s FOR UPDATE", (share_id,))
            link = cursor.fetchone()
            if not link:
                return jsonify({"success": False, "message": "This folder link has expired or been used."}), 404
            
            folder_name = link[0]
            
            # Get all file entries BEFORE deleting
            cursor.execute("""
                SELECT sfl.file_id, f.original_filename, sfl.salt_id, sfl.encrypted_aes_key
                FROM shared_folder_link_files sfl
                JOIN files f ON sfl.file_id = f.id
                WHERE sfl.share_id = %s
            """, (share_id,))
            files_data = cursor.fetchall()

            # Now safely delete the link (which will cascade delete the file entries)
            cursor.execute("DELETE FROM shared_folder_links WHERE share_id = %s", (share_id,))
            
            files = []
            for r in files_data:
                files.append({
                    "file_id": r[0],
                    "filename": r[1],
                    "salt_id": r[2],
                    "encrypted_aes_key": r[3]
                })
            
            # Removed destructive DELETE to prevent Link Burn DoS
            
        return jsonify({"success": True, "folder_name": folder_name, "files": files})
    except Exception as e:
        conn.rollback()
        print(f"Error in GET /api/folder-share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folder-share/file/<int:file_id>", methods=["GET"])
def get_folder_share_file(file_id):
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT encrypted_data, original_filename FROM files WHERE id = %s", (file_id,))
            file_record = cursor.fetchone()
            if not file_record:
                return jsonify({"success": False, "message": "File not found."}), 404
            
            encrypted_blob, original_filename = file_record
            return send_file(
                io.BytesIO(bytes(encrypted_blob)),
                mimetype='application/octet-stream',
                as_attachment=True,
                download_name=f"{original_filename}.enc",
                conditional=False
            )
    except Exception as e:
        conn.rollback()
        print(f"Error in GET /api/folder-share/file: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/files/bulk", methods=["DELETE"])
@jwt_required()
def delete_files_bulk():
    try:
        user_id = get_jwt_identity()
        file_ids = request.json.get('fileIds', [])
        if not file_ids:
            return jsonify({"success": False, "message": "No files specified."}), 400
        
        deleted = 0
        skipped = 0
        
        with conn.cursor() as cursor:
            for fid in file_ids:
                try:
                    cursor.execute("SELECT original_filename, is_deleted_by_owner FROM files WHERE id = %s AND user_id = %s", (fid, user_id))
                    file_data = cursor.fetchone()
                    if not file_data or file_data[1]:
                        skipped += 1
                        continue
                    
                    original_filename = file_data[0]
                    
                    cursor.execute("SELECT COUNT(*) FROM shared_access WHERE file_id = %s", (fid,))
                    share_count = cursor.fetchone()[0]
                    
                    cursor.execute("SELECT COUNT(*) FROM shared_folder_link_files WHERE file_id = %s", (fid,))
                    link_count = cursor.fetchone()[0]
                    
                    if share_count > 0 or link_count > 0:
                        cursor.execute("UPDATE files SET is_deleted_by_owner = TRUE WHERE id = %s AND user_id = %s RETURNING id", (fid, user_id))
                        cursor.execute("DELETE FROM folder_files WHERE file_id = %s", (fid,))
                    else:
                        cursor.execute("DELETE FROM files WHERE id = %s AND user_id = %s RETURNING id", (fid, user_id))
                    
                    if cursor.rowcount > 0:
                        log_activity(user_id, "File Deleted", f"Deleted file '{original_filename}'", cursor)
                        deleted += 1
                    else:
                        skipped += 1
                except Exception as ex:
                    print(f"Error deleting file {fid}: {ex}")
                    skipped += 1
        conn.commit()
        return jsonify({"success": True, "deleted": deleted, "skipped": skipped})
    except Exception as e:
        conn.rollback()
        print(f"Error in DELETE /api/files/bulk: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/folders/<int:folder_id>/files/bulk", methods=["POST"])
@jwt_required()
def add_files_to_folder_bulk(folder_id):
    try:
        user_id = get_jwt_identity()
        file_ids = request.json.get('fileIds', [])
        if not file_ids:
            return jsonify({"success": False, "message": "No files specified."}), 400
            
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, name FROM folders WHERE id = %s AND user_id = %s", (folder_id, user_id))
            folder = cursor.fetchone()
            if not folder:
                return jsonify({"success": False, "message": "Folder not found."}), 404
                
            cursor.execute("SELECT COUNT(*) FROM folder_files WHERE folder_id = %s", (folder_id,))
            current_count = cursor.fetchone()[0]
            if current_count + len(file_ids) > 10:
                return jsonify({"success": False, "message": f"Folder would exceed 10 file limit."}), 400
                
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            user_email = cursor.fetchone()[0]
            
            added = 0
            skipped = 0
            for fid in file_ids:
                try:
                    cursor.execute("""
                        SELECT id FROM files WHERE id = %s AND user_id = %s
                        UNION
                        SELECT file_id FROM shared_access WHERE file_id = %s AND recipient_email = %s
                    """, (fid, user_id, fid, user_email))
                    if cursor.fetchone():
                        cursor.execute("SELECT 1 FROM folder_files WHERE folder_id = %s AND file_id = %s", (folder_id, fid))
                        if cursor.fetchone():
                            skipped += 1
                            continue
                        
                        cursor.execute("INSERT INTO folder_files (folder_id, file_id) VALUES (%s, %s)", (folder_id, fid))
                        added += 1
                    else:
                        skipped += 1
                except Exception as ex:
                    print(f"Error adding file {fid} to folder: {ex}")
                    skipped += 1
        
        conn.commit()
        if added > 0:
            log_activity(user_id, "Files Added to Folder", f"Added {added} files to folder '{folder[1]}'")
        return jsonify({"success": True, "added": added, "skipped": skipped})
    except Exception as e:
        conn.rollback()
        print(f"Error in POST /api/folders/<id>/files/bulk: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/share/bulk", methods=["POST"])
@jwt_required()
def create_share_bulk():
    try:
        user_id = get_jwt_identity()
        data = request.json
        recipient_email = data.get('recipientEmail')
        files = data.get('files', [])
        
        if not recipient_email or not files:
            return jsonify({"success": False, "message": "Missing required data."}), 400
            
        shared = 0
        skipped = 0
        
        with conn.cursor() as cursor:
            cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
            sender_email = cursor.fetchone()[0]
            
            cursor.execute("SELECT id FROM users WHERE email = %s", (recipient_email,))
            recip_record = cursor.fetchone()
            
            for file_data in files:
                fid = file_data.get('fileId')
                encrypted_aes_key = file_data.get('encryptedAesKey')
                
                if not fid or not encrypted_aes_key:
                    skipped += 1
                    continue
                    
                try:
                    cursor.execute("SELECT id, original_filename FROM files WHERE id = %s AND user_id = %s", (fid, user_id))
                    file_record = cursor.fetchone()
                    if not file_record:
                        skipped += 1
                        continue
                        
                    original_filename = file_record[1]
                    
                    cursor.execute("SELECT 1 FROM shared_access WHERE file_id = %s AND recipient_email = %s", (fid, recipient_email))
                    if cursor.fetchone():
                        skipped += 1
                        continue
                        
                    cursor.execute("INSERT INTO shared_access (file_id, recipient_email, encrypted_aes_key) VALUES (%s, %s, %s)", (fid, recipient_email, encrypted_aes_key))
                    shared += 1
                    log_activity(user_id, "Internal Vault Share", f"Shared file '{original_filename}' with {recipient_email}", cursor)
                    if recip_record:
                        cursor.execute(
                            "INSERT INTO activity_logs (user_id, action, details) VALUES (%s, %s, %s)",
                            (recip_record[0], "File Received", f"'{original_filename}' was shared with you by {sender_email}")
                        )
                except Exception as ex:
                    print(f"Error bulk sharing file {fid}: {ex}")
                    skipped += 1
        
        conn.commit()
        return jsonify({"success": True, "shared": shared, "skipped": skipped})
    except Exception as e:
        conn.rollback()
        print(f"Error in POST /api/share/bulk: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

if __name__ == "__main__":
    app.run(port=5001)

