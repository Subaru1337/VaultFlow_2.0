# VaultFlow Security Audit Report

**Date:** April 19, 2026  
**Scope:** `app.py` (Flask Backend), Project Configuration, and API Interfaces  

I have conducted a thorough review of the VaultFlow codebase and identified **6 significant vulnerabilities** ranging from Critical to Medium severity. I highly recommend resolving these before deploying the platform to the public internet, as they pose significant threats to your system's stability, user privacy, and data integrity.

---

## 1. [CRITICAL] Information Disclosure via IDOR in Folder Management
**Location:** `app.py` -> `add_files_to_folder(folder_id)`  
**Impact:** Total Metadata Leak (User Emails & Filenames)  

### Description
When a user adds files to a folder using `POST /api/folders/<id>/files`, the endpoint strictly verifies that the user owns the `folder_id` but **fails completely to verify who owns the `file_ids` being injected.**
An attacker can POST arbitrary `file_ids` belonging to other users. While they cannot decrypt the data (due to AES), they can add the file to their own folder and then query `GET /api/folders/<id>/files` to leak the `original_filename` and `email` of the targeted file's owner.

### Remediation
Update the SQL query to mathematically ensure the active user has access to `fid` before inserting it into `folder_files`:
```python
cursor.execute("SELECT id FROM files WHERE id = %s AND user_id = %s", (fid, user_id))
if cursor.fetchone():
    cursor.execute("INSERT INTO folder_files ...", (folder_id, fid))
```

---

## 2. [CRITICAL] Denial of Service (DoS) via File Upload Memory Exhaustion
**Location:** `app.py` -> `upload_file()`   
**Impact:** Server crash (OOM Kill), taking the entire platform offline.  

### Description
In your file upload route, the encrypted file is processed entirely in RAM via:
```python
encrypted_data = encrypted_file.read()
```
Because there is no constraint limiting request sizes (i.e., `MAX_CONTENT_LENGTH`), an attacker can simply script an upload of a 10 GB file. The backend will attempt to load the entire 10 GB into memory, which will result in an Out Of Memory (OOM) crash of the Flask server (or its Gunicorn workers). 

### Remediation
1. Define a maximum allowed payload at the top of `app.py`:
   ```python
   app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024 # 50 Megabytes Limit
   ```
2. Refactor DB-storage methodology or use streaming uploads to AWS S3/Cloud Storage, as storing large binary blobs in PostgreSQL `BYTEA` columns is known to cripple database performance over time.

---

## 3. [HIGH] "Link Burn" Denial-of-Service on 5-Minute Direct Links
**Location:** `app.py` -> `get_share_data(share_id)`  
**Impact:** Ephemeral links get instantly destroyed and fail to work.  

### Description
For your 5-minute direct file shares, the backend immediately executes `DELETE FROM shared_files WHERE share_id = %s RETURNING...` upon the very first `GET` request. 
When a user pastes this link into Slack, Discord, iMessage, or when browsers aggressively prefetch it, these clients send automated `GET` requests to generate link previews. This triggers the deletion instantly. By the time the actual user physically clicks the link, the backend has already deleted it, throwing a 404 error.

### Remediation
Instead of a destructive `DELETE` on read, add a boolean `is_used` column or rely strictly on the `expires_at` timestamp. Run the cleanup script *only* based on timestamps or during a separate deletion operation.

---

## 4. [HIGH] MFA Bypass / Broken Session Management on Server Restart
**Location:** `app.py` -> `app.secret_key = os.urandom(24)`  
**Impact:** Users will be silently logged out or fail MFA validations randomly under production loads.  

### Description
You are using `os.urandom(24)` to dynamically generate the Flask `secret_key` every single time the application spins up. 
Because your Multi-Factor Authentication logic heavily relies on `session["mfa_user_id"]`, deploying this in a typical WSGI container with multiple parallel workers (e.g., Gunicorn) or across multiple servers means each worker will possess a different `secret_key`. A session cookie granted by Worker A will be invalid to Worker B, forcing users into an MFA failure loop.

### Remediation
Extract the secret key to your `.env` explicitly and load it statically:
```python
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "fallback-secret-for-dev")
```

---

## 5. [MEDIUM] Default Fallback Secret for JWT Keys
**Location:** `app.py` -> `app.config["JWT_SECRET_KEY"]`  
**Impact:** Complete System Takeover if deployed improperly.  

### Description
Your JWT setup falls back gracefully if the env variable isn't found:
```python
app.config["JWT_SECRET_KEY"] = os.environ.get("JWT_SECRET_KEY", "vaultflow-super-secret-key")
```
If a developer forgets to set this in the deployment environment, an attacker can use this known string (`vaultflow-super-secret-key`) to cryptographically forge admin or arbitrary user JWT tokens, instantly owning any account on the platform without passwords.

### Remediation
Remove the default fallback for production. Use strong typing so the application explicitly crashes if the key isn't provided:
```python
jwt_key = os.environ.get("JWT_SECRET_KEY")
if not jwt_key: 
    raise RuntimeError("JWT_SECRET_KEY is required in production environments!")
app.config["JWT_SECRET_KEY"] = jwt_key
```

---

## 6. [MEDIUM] Unrestricted Authentication Limits (Brute Forcing)
**Location:** `/login`, `/register`, `/verify_mfa` (Backend)  
**Impact:** Database spamming, Password Spraying, MFA Brute Force  

### Description
There is entirely zero rate-limiting on authentication actions.
1. **MFA Codes:** A 6-digit TOTP code only has 1,000,000 possibilities. Without rate limiting, an attacker with a user's password who hits the MFA gateway can easily script 1,000,000 POST requests to brute-force the code within the 30-second expiry window.
2. **Registration Spam:** A bot can repeatedly hit `/register` to bloat your `users` table and exhaust database capacity.

### Remediation
Implement Rate Limiting using standard tools like `Flask-Limiter` (e.g., limit `/login` to 5 requests per minute per IP, limiting `/verify_mfa` strictly to 5 attempts per session).
