import os
import psycopg2
import bcrypt
import uuid
from datetime import datetime, timedelta, timezone
from flask import Flask, render_template, request, redirect, url_for, session, jsonify, Response
import io
import base64
import pyotp
import qrcode
from werkzeug.middleware.proxy_fix import ProxyFix
from dotenv import load_dotenv

# FIX: Load environment variables from the .env file
load_dotenv()

app = Flask(__name__)
app.secret_key = os.urandom(24)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1)

# FIX: Use the correct environment variable name
DATABASE_URL = os.environ.get('DATABASE_URL')
if not DATABASE_URL:
    raise RuntimeError("FATAL ERROR: DATABASE_URL is not set in your .env file.")

try:
    conn = psycopg2.connect(DATABASE_URL)
except psycopg2.OperationalError as e:
    raise RuntimeError(f"FATAL ERROR: Could not connect to the database. Check your DATABASE_URL. Error: {e}")

# REMOVED: The fragile @before_request and @after_request handlers.
# Cursor management is now handled inside each function.

@app.route("/")
def index():
    if "user_id" in session: return redirect(url_for("dashboard"))
    return render_template("index.html")

@app.route("/register", methods=["POST"])
def register():
    try:
        email, password = request.form["email"], request.form["password"]
        salt_id = request.form.get("salt_id")
        rsa_public_key = request.form.get("rsa_public_key")
        rsa_private_key_enc = request.form.get("rsa_private_key_enc")
        
        if not salt_id or not rsa_public_key or not rsa_private_key_enc:
            return jsonify({"success": False, "message": "Missing encryption keys. Please try again."}), 400

        password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
        totp_secret = pyotp.random_base32()
        
        # FIX: Use a 'with' block for robust cursor management
        with conn.cursor() as cursor:
            cursor.execute("INSERT INTO users (email, password_hash, salt_id, totp_secret, rsa_public_key, rsa_private_key_enc) VALUES (%s, %s, %s, %s, %s, %s)", (email, password_hash, salt_id, totp_secret, rsa_public_key, rsa_private_key_enc))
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
                    session["user_id"], session["email"] = user_id, email
                    return jsonify({"success": True, "salt": salt_id, "rsa_private_key_enc": rsa_private_key_enc, "rsa_public_key": rsa_public_key})
                else:
                    # Require MFA
                    session["mfa_user_id"] = user_id
                    session["mfa_email"] = email
                    return jsonify({"success": True, "require_mfa": True})
        
        return jsonify({"success": False, "message": "Invalid credentials."}), 401
    except Exception as e:
        print(f"Error in /login: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/dashboard")
def dashboard():
    if "user_id" not in session: return redirect(url_for("index"))
    return render_template("dashboard.html")

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("index"))

@app.route("/upload", methods=["POST"])
def upload_file():
    if "user_id" not in session: return jsonify({"success": False, "message": "Unauthorized"}), 401
    try:
        if 'file' not in request.files or 'filename' not in request.form: return jsonify({"success": False, "message": "Missing file or filename"}), 400
        user_id = session["user_id"]
        encrypted_file, original_filename = request.files['file'], request.form['filename']
        encrypted_aes_key = request.form.get('encrypted_aes_key')
        encrypted_data = encrypted_file.read()
        with conn.cursor() as cursor:
            cursor.execute("INSERT INTO files (user_id, original_filename, encrypted_data, encrypted_aes_key) VALUES (%s, %s, %s, %s)", (user_id, original_filename, encrypted_data, encrypted_aes_key))
        conn.commit()
        return jsonify({"success": True, "message": "File uploaded successfully."})
    except Exception as e:
        conn.rollback()
        print(f"Error in /upload: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/files", methods=["GET"])
def list_files():
    if "user_id" not in session: return jsonify({"success": False, "message": "Unauthorized"}), 401
    try:
        user_id = session["user_id"]
        email = session["email"]
        files = []
        with conn.cursor() as cursor:
            cursor.execute("SELECT id, original_filename, created_at, 'owned' as source FROM files WHERE user_id = %s ORDER BY created_at DESC", (user_id,))
            for r in cursor.fetchall():
                files.append({"id": r[0], "name": r[1], "date": r[2].strftime("%Y-%m-%d %H:%M:%S"), "source": r[3]})
            
            cursor.execute("""
                SELECT f.id, f.original_filename, s.created_at, 'shared' as source 
                FROM shared_access s 
                JOIN files f ON s.file_id = f.id 
                WHERE s.recipient_email = %s 
                ORDER BY s.created_at DESC
            """, (email,))
            for r in cursor.fetchall():
                files.append({"id": r[0], "name": r[1], "date": r[2].strftime("%Y-%m-%d %H:%M:%S"), "source": r[3]})
                
        return jsonify(files)
    except Exception as e:
        print(f"Error in /files: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/download/<int:file_id>", methods=["GET"])
def download_file(file_id):
    if "user_id" not in session: return jsonify({"success": False, "message": "Unauthorized"}), 401
    try:
        user_id = session["user_id"]
        email = session["email"]
        with conn.cursor() as cursor:
            cursor.execute("SELECT encrypted_data, original_filename, encrypted_aes_key FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            file_data = cursor.fetchone()
            if file_data:
                encrypted_blob, original_filename, encrypted_aes_key = file_data
                return Response(bytes(encrypted_blob), mimetype='application/octet-stream', headers={"Content-Disposition": f"attachment;filename={original_filename}.enc", "X-Encrypted-AES-Key": encrypted_aes_key})
                
            cursor.execute("""
                SELECT f.encrypted_data, f.original_filename, s.encrypted_aes_key 
                FROM shared_access s 
                JOIN files f ON s.file_id = f.id 
                WHERE s.file_id = %s AND s.recipient_email = %s
            """, (file_id, email))
            shared_data = cursor.fetchone()
            if shared_data:
                encrypted_blob, original_filename, encrypted_aes_key = shared_data
                return Response(bytes(encrypted_blob), mimetype='application/octet-stream', headers={"Content-Disposition": f"attachment;filename={original_filename}.enc", "X-Encrypted-AES-Key": encrypted_aes_key})
                
        return jsonify({"success": False, "message": "File not found or permission denied"}), 404
    except Exception as e:
        print(f"Error in /download: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/delete/<int:file_id>", methods=["DELETE"])
def delete_file(file_id):
    if "user_id" not in session: return jsonify({"success": False, "message": "Unauthorized"}), 401
    try:
        user_id = session["user_id"]
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM files WHERE id = %s AND user_id = %s RETURNING id", (file_id, user_id))
            deleted_id = cursor.fetchone()
        conn.commit()
        if deleted_id: return jsonify({"success": True, "message": "File deleted."})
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
            cursor.execute("SELECT rsa_public_key FROM users WHERE email = %s", (email,))
            user = cursor.fetchone()
            if user and user[0]:
                return jsonify({"success": True, "public_key": user[0]})
        return jsonify({"success": False, "message": "User not found or has no public key."}), 404
    except Exception as e:
        print(f"Error in /public-key: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/create-share", methods=["POST"])
def create_share():
    if "user_id" not in session: return jsonify({"success": False, "message": "Unauthorized"}), 401
    try:
        file_id = request.form.get('file_id')
        recipient_email = request.form.get('recipient_email')
        encrypted_aes_key = request.form.get('encrypted_aes_key')
        
        if not file_id or not recipient_email or not encrypted_aes_key:
            return jsonify({"success": False, "message": "Missing required data for sharing."}), 400
            
        user_id = session["user_id"]
        with conn.cursor() as cursor:
            cursor.execute("SELECT id FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            if not cursor.fetchone():
                return jsonify({"success": False, "message": "File not found or permission denied."}), 404
                
            cursor.execute("INSERT INTO shared_access (file_id, recipient_email, encrypted_aes_key) VALUES (%s, %s, %s)", (file_id, recipient_email, encrypted_aes_key))
        conn.commit()
        return jsonify({"success": True, "message": f"File shared securely with {recipient_email}!"})
    except Exception as e:
        conn.rollback()
        print(f"An error occurred in /create-share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/verify_mfa", methods=["POST"])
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
                session["user_id"] = user_id
                session["email"] = session.get("mfa_email")
                session.pop("mfa_user_id", None)
                session.pop("mfa_email", None)
                return jsonify({"success": True, "salt": salt_id, "rsa_private_key_enc": rsa_private_key_enc, "rsa_public_key": rsa_public_key})
                
        return jsonify({"success": False, "message": "Invalid MFA code."}), 401
    except Exception as e:
        print(f"Error in /verify_mfa: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/api/direct-share", methods=["POST"])
def direct_share():
    if "user_id" not in session: return jsonify({"success": False, "message": "Unauthorized"}), 401
    try:
        file_id = request.form.get('file_id')
        salt_id = request.form.get('salt_id')
        encrypted_aes_key = request.form.get('encrypted_aes_key')
        
        if not file_id or not salt_id or not encrypted_aes_key:
            return jsonify({"success": False, "message": "Missing required data for direct sharing."}), 400
            
        user_id = session["user_id"]
        with conn.cursor() as cursor:
            # Verify file ownership
            cursor.execute("SELECT id FROM files WHERE id = %s AND user_id = %s", (file_id, user_id))
            if not cursor.fetchone():
                return jsonify({"success": False, "message": "File not found or permission denied."}), 404
                
            share_id = str(uuid.uuid4())
            expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
            
            cursor.execute("INSERT INTO shared_files (share_id, file_id, salt_id, encrypted_aes_key, expires_at) VALUES (%s, %s, %s, %s, %s)", 
                           (share_id, file_id, salt_id, encrypted_aes_key, expires_at))
        conn.commit()
        
        share_url = url_for('view_share', share_id=share_id, _external=True)
        return jsonify({"success": True, "share_url": share_url, "message": "5-minute destructible link created successfully!"})
    except Exception as e:
        conn.rollback()
        print(f"An error occurred in /api/direct-share: {e}")
        return jsonify({"success": False, "message": "An internal server error occurred."}), 500

@app.route("/share/<share_id>")
def view_share(share_id):
    return render_template("share.html", share_id=share_id)

@app.route("/api/share/<share_id>", methods=["GET"])
def get_share_data(share_id):
    try:
        with conn.cursor() as cursor:
            # First, clean up any expired links
            cursor.execute("DELETE FROM shared_files WHERE expires_at <= CURRENT_TIMESTAMP")
            conn.commit()
            
            # Atomic fetch and delete for the requested share_id
            cursor.execute("""
                DELETE FROM shared_files 
                WHERE share_id = %s
                RETURNING file_id, salt_id, encrypted_aes_key
            """, (share_id,))
            share_record = cursor.fetchone()
            
            if not share_record:
                conn.commit()
                return jsonify({"success": False, "message": "This secure link has expired, been used, or does not exist."}), 404
                
            file_id, salt_id, encrypted_aes_key = share_record
            conn.commit()
            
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

if __name__ == "__main__":
    app.run(debug=True, port=5001)

