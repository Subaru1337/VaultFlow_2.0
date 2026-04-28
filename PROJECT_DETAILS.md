# VaultFlow - Zero-Knowledge File Encryption Platform (v3.0)

VaultFlow is a high-security, zero-knowledge file storage and sharing platform. Built with a "privacy-first" architecture, it ensures that sensitive data remains encrypted from the moment it leaves the user's browser until it is safely back in the user's or their intended recipient's hands.

---

## 🚀 Key Features and Architecture

### 1. Zero-Knowledge Architecture
VaultFlow operates on a strict zero-knowledge principle. The server stores files but **cannot read them**, and it never possesses the necessary keys to decrypt them. All encryption and decryption logic executes entirely locally in the user's browser using the Web Crypto API.

### 2. Hybrid Encryption System
To balance performance with security and shareability, VaultFlow uses a hybrid encryption model:
*   **AES-GCM (256-bit)**: Used for high-speed symmetric encryption of the actual file data blobs. Each file gets its own unique AES key and IV upon upload.
*   **RSA-OAEP (2048-bit)**: Used to securely wrap (encrypt) the AES keys. The user's RSA Public Key is used to "lock" the AES key so only they (and explicitly granted users) can unlock it.

### 3. Server-Signed Public Key Verification (Anti-Spoofing)
To prevent "Malicious Admin" attacks where a server could intentionally serve an attacker's public key during a share request, VaultFlow implements a cryptographic signature system:
*   The backend holds a secure **ECDSA P-256 Signing Key**.
*   During registration, the backend signs the user's RSA Public Key and stores the signature.
*   The frontend securely holds the corresponding ECDSA Public Verify Key (`NEXT_PUBLIC_SERVER_VERIFY_KEY`).
*   Before the browser re-encrypts any file for sharing, it cryptographically verifies the recipient's public key against the signature, ensuring it has not been tampered with by the server.

### 4. Comprehensive File Access Systems
*   **Internal Secure Sharing**: Users can share files with other registered VaultFlow users.
    1. The system fetches the recipient's **RSA Public Key** AND **Signature**.
    2. The sharer's browser verifies the signature against the trusted root key.
    3. The sharer's browser decrypts the AES key using their own Private Key.
    4. The sharer's browser *re-encrypts* the AES key using the verified *recipient's* Public Key.
    5. The server stores this new encrypted key blob in `shared_access` table without ever seeing the raw file or key.
*   **Extramural "Direct" Sharing**: Users can generate ephemeral, 5-minute self-destructing access links for users outside VaultFlow. The link relies on a custom 5-10 character password which is used to encrypt the AES key, granting temporary, password-protected access to a file that automatically deletes its access record upon initial download or timeout.

### 5. Advanced Authentication & Security
*   **Multi-Factor Authentication (MFA)**: VaultFlow enforces **TOTP (Time-based One-Time Passwords)** via PyOTP during the login process, preventing JWT issuance until the second factor is verified.
*   **Secure Key Derivation (PBKDF2)**: A master key is derived from the user's password using **PBKDF2** with **390,000 iterations**. This master key is used locally to lock and unlock the user's RSA Private Key.
*   **JWT Security**: Sessions are managed securely using JSON Web Tokens (2-hour expiry).
*   **Strict Password Policies**: VaultFlow requires complex passwords for accounts (8-64 chars, mixed case, numbers, and symbols) to ensure strong encryption seeds with high entropy.
*   **Rate Limiting**: Production-grade brute-force protection is enforced via `Flask-Limiter` on all authentication endpoints (`/login`, `/register`, `/verify_mfa`).

### 6. Encrypted Folder Management
VaultFlow supports organizing encrypted files into **folders** for better vault management:
*   Users can create named folders and add up to **10 files per folder** (from both owned and shared files).
*   **Tabbed Dashboard**: The dashboard uses a 4-tab navigation system: "My Vault", "Shared With Me", "Shared By Me", and "Folders".
*   **Folder Drill-Down View**: Clicking a folder opens a dedicated view showing all contained files, with action buttons for "Add Files", "Share Folder", and "Direct Link".
*   **File Picker Modal**: A checkbox-based modal lets users batch-add files to folders from their entire vault (owned + shared).
*   Deleting a folder only removes the organizational container — the underlying encrypted files remain safely in the vault.

### 7. Folder Sharing System
VaultFlow extends its sharing model to support entire folders:
*   **Internal Folder Share**: When a user shares a folder with another registered user, the frontend iterates through every file in the folder concurrently (via `Promise.all`), decrypts each file's AES key, and re-encrypts it with the recipient's verified RSA public key (same server-signature verification as single-file sharing). The recipient sees the shared folder in their Folders tab with a "Shared" badge and the sender's email.
*   **Direct Folder Link (ZIP Download)**: Users can generate a 5-minute self-destructing password-protected link for an entire folder. Each file's AES key is re-encrypted with a password-derived key (PBKDF2) — all files processed concurrently via `Promise.all`. When the recipient opens the link and enters the password, the browser downloads all encrypted files in parallel, decrypts them all using the Web Crypto API, bundles them into a **ZIP archive** using the **JSZip** library entirely client-side, and triggers a single `.zip` download. The link self-destructs after first access.

### 8. Bulk File Operations
VaultFlow supports performing actions on multiple files simultaneously, without compromising the zero-knowledge model:
*   **Bulk Mode Toggle**: A "Select files" button activates bulk mode in the "My Vault" and "Shared With Me" tabs. Checkboxes appear on each file card, with an indeterminate "Select All" header checkbox. Individual file action buttons are hidden during bulk mode to reduce clutter.
*   **Floating Bulk Toolbar**: When one or more files are selected, a floating action bar appears at the bottom of the screen showing the selection count and three actions: **Move to Folder**, **Share**, and **Delete**.
*   **Bulk Delete**: Sends a single `DELETE /api/files/bulk` request with an array of file IDs. The backend applies the same soft-delete / hard-delete logic as individual deletion, checking for active shares per file.
*   **Bulk Move to Folder**: Opens the `BulkMoveModal` which lets the user pick an existing folder or create a new one inline. Sends a single `POST /api/folders/<id>/files/bulk` request. The 10-file-per-folder limit is enforced server-side.
*   **Bulk Share**: Opens `BulkShareModal`. For each owned file, the browser:
    1. Fetches the encrypted AES key.
    2. Decrypts it using the cached RSA private key.
    3. Re-encrypts it for the recipient's verified public key.
    All file operations run **concurrently** via `Promise.all` with a live progress counter. Shared files that the user doesn't own are skipped automatically. A single `POST /api/share/bulk` call submits all re-encrypted keys.

### 9. Performance Optimizations
Several speedups have been implemented while maintaining the zero-knowledge guarantee:

*   **RSA Private Key Caching**: The unlocked RSA `CryptoKey` object is cached in module-level memory for 15 minutes (`getOrUnlockPrivateKey`). The expensive PBKDF2 derivation and RSA private key decryption only run once per session, not on every file operation. The cache is cleared immediately on "Lock Vault" via `clearPrivateKeyCache()`.
*   **Promise.all Parallelization**: All folder crypto operations (folder share, folder direct link generation, direct folder link download, bulk share) have been refactored from sequential `for...of` loops to concurrent `Promise.all` over `.map()`. This allows all N network HEAD requests, RSA decryptions, and re-encryptions to execute simultaneously, cutting total processing time from O(N) to O(1) network round-trips.
*   **Chunked Upload**: Large files are split into **2 MB chunks** client-side and uploaded sequentially to `POST /api/files/upload-chunk`. The server stores each chunk as a `.part` file in `/tmp`, then assembles and inserts on the final chunk. This eliminates the 50 MB `MAX_CONTENT_LENGTH` limit for a single body, provides real chunk-level progress feedback, and allows uploads to resume conceptually per chunk. Stale part files older than 1 hour are auto-cleaned.

### 10. Activity Logging & Audit Timeline
VaultFlow tracks all significant user actions in a secure audit trail stored in the `activity_logs` database table:
*   **Tracked Events**: Account Login (MFA/Standard), Account Logout, File Encrypted & Uploaded (including chunked), File Decrypted & Downloaded, File Permanently Deleted, Internal Vault Share, File Received (logged on recipient's timeline), 5-Minute Direct Link Created, Folder Created, Folder Deleted, Folder Shared, Folder Direct Link Created, Files Added to Folder, Bulk Delete, Bulk Share, Bulk Move.
*   **Activity Log Page**: A dedicated `/dashboard/activity` page renders all logged events as a chronological timeline with context-aware icons and localized timestamps.
*   **Zero-Knowledge Integrity**: Logging occurs server-side based on event triggers. The system never logs raw file content, AES keys, or any decrypted data.

### 11. Real-Time Notifications
*   The notification bell icon in the dashboard header dynamically detects new shared files on page load.
*   When a new file is shared with the user, a **teal notification dot** appears on the bell icon.
*   Clicking the bell opens a dropdown showing the notification message (who shared what). The dot clears after acknowledgment.
*   If no new notifications exist, the dropdown shows "No new notifications".

### 12. Secure Logout ("Lock Vault")
*   The "Lock Vault" button in the sidebar performs a secure logout by:
    1. Sending a `POST` request to `/api/logout` to formally log the "Account Logout" event in the activity timeline.
    2. Clearing all session storage (JWT token, RSA keys, user email, salt).
    3. Calling `clearPrivateKeyCache()` to instantly wipe the in-memory RSA private key cache.
    4. Redirecting to the login page.

### 13. Security Hardening & Resilience
VaultFlow has undergone a comprehensive security audit and hardening phase for production readiness:
*   **DoS Mitigation**: The server enforces a **50MB `MAX_CONTENT_LENGTH`** globally. The chunk upload route adds a separate route-level 4MB guard per chunk request.
*   **IDOR Prevention**: All API endpoints (especially folder manipulation and file access) perform strict cross-checks between the requester's identity and the underlying resource ownership/shared-access records.
*   **Path Traversal Prevention**: The chunk upload route validates `uploadId` against a strict UUID regex before constructing any file paths in `/tmp`.
*   **HTTP Security Headers**: The platform enforces strict security headers, including **Strict-Transport-Security (HSTS)**, **X-Content-Type-Options: nosniff**, **X-Frame-Options: DENY**, and **X-XSS-Protection**.
*   **Session Persistence**: Authentication utilizes static `FLASK_SECRET_KEY` and `JWT_SECRET_KEY` environment variables to ensure session stability across server restarts.

### 14. Soft Deletion & Data Persistence
To prevent accidental data loss for recipients, VaultFlow implements a robust deletion logic:
*   **Shared Item Retention**: When an owner deletes a file or folder from their dashboard, the system checks for active shares. If shared, the item is "soft-deleted" (hidden from the owner's vault) but persists in the recipient's "Shared With Me" view and the owner's "Shared By Me" audit log.
*   **Physical Cleanup**: The system only performs a hard `DELETE` of the underlying binary data and database records if the item has no active shares or links.
*   **Referential Integrity**: Deletion logic includes automatic cleanup of organizational links (e.g., removing a file from folders) without breaking the re-encrypted key materials required by recipients.
*   **Bulk Delete Safety**: The bulk delete endpoint (`DELETE /api/files/bulk`) applies the same soft/hard-delete logic per file, with IDOR ownership verification on each ID in the batch.

### 15. UI/UX Stability
*   **React Reconciliation**: Component grids (Folder Grid, File List) utilize compound keys to eliminate React duplicate key warnings.
*   **Backend Reliability**: The download system uses `flask.send_file` with `io.BytesIO` to resolve "socket hang up" issues and ensure consistent header delivery.
*   **Database Robustness**: All backend routes implement ubiquitous `conn.rollback()` handling to prevent database transaction deadlocks.

---

## 🛠️ Step-by-Step Data Flow

### The Registration Flow
1.  User enters their email and password.
2.  The browser generates a new **RSA Key Pair** (Public and Private).
3.  A unique **Salt** is generated.
4.  **PBKDF2** (390,000 iterations) derives a "Master Key" from the password and salt.
5.  The **RSA Private Key** is encrypted with this Master Key (AES-GCM).
6.  The email, bcrypt hashed password, Salt, Public Key, and **Encrypted Private Key** are sent to the Postgres database.
7.  The server uses its ECDSA Private Key to sign the Public Key and stores the `public_key_signature`.

### The Upload Flow (Chunked)
1.  A random **AES-256 Key** and **IV** are generated for the specific file.
2.  The file blob is encrypted with AES-GCM in the browser.
3.  The AES key is encrypted with the user's **RSA Public Key**.
4.  The encrypted blob is split into **2 MB chunks** by `uploadInChunks()` in `crypto.ts`.
5.  Each chunk is POSTed sequentially to `/api/files/upload-chunk` with the JWT bearer token.
6.  The backend saves each chunk as `/tmp/vaultflow_<uploadId>_<index>.part`.
7.  On the final chunk, the server reassembles all parts, deletes the `.part` files, inserts the assembled blob into the `files` table, and logs the activity.
8.  The upload progress bar updates after each chunk.

### The Download Flow
1.  The user requests a download and enters their vault password.
2.  `getOrUnlockPrivateKey()` checks the 15-minute module-level cache. If valid, returns cached `CryptoKey` immediately (no PBKDF2 re-derivation). Otherwise unlocks and caches.
3.  The server returns the encrypted file blob and the encrypted AES key.
4.  The browser decrypts the **AES Key** envelope using the Private Key.
5.  The browser decrypts the file data using the raw AES Key and triggers a client-side download.
6.  An activity log entry "File Decrypted & Downloaded" is recorded.

### The Single-File Share Flow
1.  User selects a file, enters recipient email and vault password.
2.  Frontend fetches recipient's public key + ECDSA signature from the server.
3.  `verifyServerSignature()` validates the key against the embedded ECDSA verify key.
4.  `getOrUnlockPrivateKey()` returns the cached or freshly-derived RSA private key.
5.  AES key is decrypted, then re-encrypted with the recipient's verified RSA public key.
6.  `POST /share` sends the re-encrypted AES key blob. Server writes to `shared_access`.

### The Bulk Share Flow
1.  User selects N owned files and enters recipient email + vault password.
2.  Frontend verifies recipient key (once), unlocks RSA private key (once, cached).
3.  `Promise.all` fires N concurrent HEAD requests to retrieve all encrypted AES keys.
4.  Concurrently, each AES key is decrypted and re-encrypted for the recipient.
5.  A single `POST /api/share/bulk` sends all re-encrypted key blobs. Backend writes N `shared_access` rows and N `activity_logs` entries.

### The Folder Sharing Flow
1.  User opens a folder and clicks "Share Folder".
2.  Frontend fetches and verifies recipient's public key; unlocks RSA private key (cached).
3.  `Promise.all` over all folder files: for each file, HEAD request → RSA decrypt → RSA re-encrypt, all concurrently.
4.  All re-encrypted key blobs sent in one `POST /api/folders/<id>/share`.
5.  Backend creates `shared_access` entries for each file + a `shared_folders` record.

### The Folder Direct Link Flow
1.  User opens a folder and clicks "Direct Link".
2.  Frontend unlocks RSA private key (cached); imports PBKDF2 base key from link password.
3.  `Promise.all` over all folder files: each file's AES key is decrypted and re-encrypted with a per-file PBKDF2-derived key (unique salt + IV per file), concurrently.
4.  All encrypted key materials sent to backend → `shared_folder_links` + `shared_folder_link_files` records (5-min expiry).
5.  Recipient opens `/share/folder/[id]`, enters password.
6.  Backend returns all file metadata and **self-destructs** the link record.
7.  `Promise.all` concurrently downloads + decrypts all encrypted file blobs.
8.  All decrypted files are bundled into a ZIP using JSZip → single `.zip` download.

---

## 💻 Tech Stack & Tooling

*   **Backend**: Python (Flask) RESTful API.
*   **Database**: PostgreSQL (psycopg2).
*   **Authentication & Session**: Bcrypt (passwords), PyOTP (MFA/TOTP), flask_jwt_extended (JWT).
*   **Frontend**: Next.js 16 (React), TypeScript, Tailwind CSS, Lucide Icons.
*   **Cryptography**: Web Crypto API (AES-256-GCM, RSA-2048-OAEP, PBKDF2 390k iterations, ECDSA P-256).
*   **Client-Side Libraries**: JSZip (folder ZIP assembly).
*   **Proxy**: Next.js `rewrites()` in `next.config.mjs` proxies `/api/flask/*` → `http://127.0.0.1:5001/*`.

---

## 📁 Project Structure

```text
VaultFlow/
├── app.py                        # Main Flask Backend & all API routes
├── schema.sql                    # PostgreSQL database schemas
├── .env                          # API Keys, Database URLs, JWT Secrets
├── requirements.txt              # Python backend dependencies
├── generate_server_keys.py       # One-time ECDSA signing key pair generator
├── alter_db_signatures.py        # Migration: public_key_signature column
├── alter_db_activity_logs.py     # Migration: activity_logs table
├── alter_db_folders.py           # Migration: folders + folder_files tables
├── alter_db_folder_sharing.py    # Migration: shared_folders + shared_folder_links tables
├── alter_db_soft_delete.py       # Migration: is_deleted_by_owner columns
├── frontend/                     # Next.js Application
│   ├── app/                      # App Router pages
│   │   ├── login/                # Login page with MFA support
│   │   ├── register/             # Registration page with RSA key generation
│   │   ├── dashboard/            # Main vault dashboard
│   │   │   ├── page.tsx          # Dashboard: 4-tab system, bulk mode, folder management
│   │   │   ├── activity/         # Activity log timeline page
│   │   │   └── layout.tsx        # Dashboard layout with sidebar
│   │   ├── share/
│   │   │   ├── [id]/             # Single-file direct share download page
│   │   │   └── folder/[id]/      # Folder ZIP direct share download page (parallel decrypt)
│   │   └── page.tsx              # Landing page
│   ├── components/
│   │   ├── dashboard/
│   │   │   ├── header.tsx                  # Dashboard header with notification bell
│   │   │   ├── sidebar.tsx                 # Sidebar with Lock Vault + clearPrivateKeyCache
│   │   │   ├── file-list.tsx               # File listing with bulk checkbox support
│   │   │   ├── upload-zone.tsx             # Drag-and-drop upload → chunked upload
│   │   │   ├── share-modal.tsx             # Single-file internal share modal
│   │   │   ├── direct-link-modal.tsx       # Single-file direct link modal
│   │   │   ├── folder-grid.tsx             # Folder card grid with shared badges
│   │   │   ├── create-folder-modal.tsx     # New folder creation modal
│   │   │   ├── add-files-modal.tsx         # File picker for adding to folders
│   │   │   ├── share-folder-modal.tsx      # Folder share modal (parallel RSA)
│   │   │   ├── direct-folder-link-modal.tsx# Folder direct link modal (parallel PBKDF2)
│   │   │   ├── password-modal.tsx          # Vault password unlock modal
│   │   │   ├── bulk-move-modal.tsx         # Bulk move to folder modal
│   │   │   └── bulk-share-modal.tsx        # Bulk share modal (parallel RSA + progress)
│   │   └── ...                             # Auth components, particle mesh, toast, etc.
│   ├── lib/
│   │   ├── crypto.ts             # Core crypto: AES, RSA, PBKDF2, ECDSA verify,
│   │   │                         # RSA key cache (getOrUnlockPrivateKey),
│   │   │                         # uploadInChunks (2MB chunked upload)
│   │   ├── api.ts                # authFetch helper with JWT injection
│   │   └── utils.ts              # Utility functions (cn, etc.)
│   ├── next.config.mjs           # Proxy rewrites: /api/flask/* → Flask:5001
│   └── package.json              # Node.js dependencies (includes jszip)
└── .gitignore
```

---

## 🗄️ Database Tables

| Table | Purpose |
|-------|---------|
| `users` | Email, bcrypt hash, salt, RSA public key (JWK), encrypted RSA private key, MFA secret, `public_key_signature` |
| `files` | `user_id`, `original_filename`, `encrypted_data` (AES-GCM blob), `encrypted_aes_key`, `created_at`, `is_deleted_by_owner` |
| `shared_access` | Maps `file_id` → `recipient_email` with re-encrypted AES key for internal sharing |
| `shared_files` | Ephemeral direct share links: UUID `share_id`, password-encrypted AES keys, salt/IV, `expires_at` |
| `folders` | `user_id`, folder `name`, `created_at`, `is_deleted_by_owner` |
| `folder_files` | Join table: `folder_id` → `file_id` with `UNIQUE(folder_id, file_id)` constraint |
| `shared_folders` | Folder share records: `folder_id`, `owner_id`, `recipient_email`, `folder_name` |
| `shared_folder_links` | Ephemeral folder direct links: UUID `share_id`, `folder_name`, `expires_at` |
| `shared_folder_link_files` | Per-file crypto for folder links: `share_id`, `file_id`, `salt_id` (iv:salt hex), `encrypted_aes_key` |
| `activity_logs` | Audit trail: `user_id`, `action`, `details`, `created_at` |

---

## 🔑 Backend API Routes Reference

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/register` | — | Register user, generate + sign RSA key pair |
| POST | `/login` | — | Authenticate, issue JWT (post-MFA) |
| POST | `/verify_mfa` | — | Verify TOTP, issue JWT |
| GET | `/files` | JWT | List owned + shared files |
| POST | `/upload` | JWT | Single-body encrypted file upload (legacy) |
| POST | `/api/files/upload-chunk` | JWT | 2MB chunk upload; assembles on final chunk |
| GET | `/download/<id>` | JWT | Download encrypted blob + AES key header |
| DELETE | `/delete/<id>` | JWT | Soft or hard delete a single file |
| DELETE | `/api/files/bulk` | JWT | Bulk soft/hard delete with IDOR check |
| POST | `/share` | JWT | Share single file (re-encrypted AES key) |
| POST | `/api/share/bulk` | JWT | Bulk share N files with one recipient |
| GET | `/public-key` | JWT | Fetch recipient RSA public key + signature |
| GET | `/api/share/<id>` | — | Fetch direct share metadata + self-destruct |
| GET | `/api/share/file/<id>` | — | Download encrypted blob for direct share |
| POST | `/api/folders` | JWT | Create folder |
| GET | `/api/folders` | JWT | List all folders |
| DELETE | `/api/folders/<id>` | JWT | Delete folder (soft/hard) |
| GET | `/api/folders/<id>/files` | JWT | List files in folder |
| POST | `/api/folders/<id>/files` | JWT | Add single file to folder |
| POST | `/api/folders/<id>/files/bulk` | JWT | Bulk add files to folder (10-file limit) |
| POST | `/api/folders/<id>/share` | JWT | Share folder (batch re-encrypted keys) |
| POST | `/api/folders/<id>/direct-share` | JWT | Generate folder direct link |
| GET | `/api/folder-share/<id>` | — | Fetch folder link metadata + self-destruct |
| GET | `/api/folder-share/file/<id>` | — | Download single file blob for folder link |
| GET | `/api/notifications` | JWT | Check for new shared files |
| GET | `/api/activity` | JWT | Fetch activity log |
| POST | `/api/logout` | JWT | Secure logout + log event |

---

## 🔒 Security Summary

*   **Encryption**: AES-256-GCM (files), RSA-2048-OAEP (key wrapping), ECDSA P-256 (server signatures).
*   **Key Derivation**: PBKDF2-SHA256, 390,000 iterations.
*   **Authentication**: JWT (2h expiry), MFA (TOTP via PyOTP), Bcrypt (password hashing).
*   **Integrity**: Server-signed RSA public keys; client-side ECDSA verification before every share.
*   **Protection**: HSTS, Rate Limiting (Flask-Limiter), Soft-Deletion, IDOR Prevention, DoS Mitigation, UUID-regex path sanitisation on chunk uploads.
*   **In-Memory Key Caching**: RSA private key cached as `CryptoKey` for 15 minutes in JS module memory. Cleared on vault lock.
