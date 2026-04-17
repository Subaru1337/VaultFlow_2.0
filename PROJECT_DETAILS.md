# VaultFlow - Zero-Knowledge File Encryption Platform (v2.0)

VaultFlow is a high-security, zero-knowledge file storage and sharing platform. Built with a "privacy-first" architecture, it ensures that sensitive data remains encrypted from the moment it leaves the user's browser until it is safely back in the user's or their intended recipient's hands.

## 🚀 Key Features and Architecture

### 1. Zero-Knowledge Architecture
VaultFlow operates on a strict zero-knowledge principle. The server stores files but **cannot read them**, and it never possesses the necessary keys to decrypt them. All encryption and decryption logic executes entirely locally in the user's browser using the Web Crypto API.

### 2. Hybrid Encryption System
To balance performance with security and shareability, VaultFlow uses a hybrid encryption model:
*   **AES-GCM (256-bit)**: Used for high-speed symmetric encryption of the actual file data blobs. Note: Each file gets its own unique AES key and IV upon upload.
*   **RSA-OAEP (2048-bit)**: Used to securely wrap (encrypt) the AES keys. The user's RSA Public Key is used to "lock" the AES key so only they (and explicitly granted users) can unlock it.

### 3. Server-Signed Public Key Verification (Anti-Spoofing)
To prevent "Malicious Admin" attacks where a server could intentionally serve an attacker's public key during a share request, VaultFlow implements a cryptographic signature system:
*   The backend holds a secure **ECDSA P-256 Signing Key**.
*   During registration, the backend signs the user's RSA Public Key and stores the signature.
*   The frontend securely holds the corresponding ECDSA Public Verify Key.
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
*   **JWT Security**: Sessions are managed securely using JSON Web Tokens.
*   **Strict Password Policies**: VaultFlow requires complex passwords for accounts (8-15 chars, mixed case, numbers, and symbols) to ensure strong encryption seeds.

### 6. Encrypted Folder Management
VaultFlow supports organizing encrypted files into **folders** for better vault management:
*   Users can create named folders and add up to **10 files per folder** (from both owned and shared files).
*   **Tabbed Dashboard**: The dashboard uses a 4-tab navigation system: "My Vault", "Shared With Me", "Shared By Me", and "Folders".
*   **Folder Drill-Down View**: Clicking a folder opens a dedicated view showing all contained files, with action buttons for "Add Files", "Share Folder", and "Direct Link".
*   **File Picker Modal**: A checkbox-based modal lets users batch-add files to folders from their entire vault (owned + shared).
*   Deleting a folder only removes the organizational container — the underlying encrypted files remain safely in the vault.

### 7. Folder Sharing System
VaultFlow extends its sharing model to support entire folders:
*   **Internal Folder Share**: When a user shares a folder with another registered user, the frontend iterates through every file in the folder, decrypts each file's AES key, and re-encrypts it with the recipient's verified RSA public key (same server-signature verification as single-file sharing). The recipient sees the shared folder in their Folders tab with a "Shared" badge and the sender's email.
*   **Direct Folder Link (ZIP Download)**: Users can generate a 5-minute self-destructing password-protected link for an entire folder. Each file's AES key is re-encrypted with a password-derived key (PBKDF2). When the recipient opens the link and enters the password, the browser downloads each encrypted file individually, decrypts them all using the Web Crypto API, bundles them into a **ZIP archive** using the **JSZip** library entirely client-side, and triggers a single `.zip` download. The link self-destructs after first access.

### 8. Activity Logging & Audit Timeline
VaultFlow tracks all significant user actions in a secure audit trail stored in the `activity_logs` database table:
*   **Tracked Events**: Account Login (MFA/Standard), Account Logout, File Encrypted & Uploaded, File Decrypted & Downloaded, File Permanently Deleted, Internal Vault Share, File Received (logged on recipient's timeline), 5-Minute Direct Link Created, Folder Created, Folder Deleted, Folder Shared, Folder Direct Link Created, Files Added to Folder.
*   **Activity Log Page**: A dedicated `/dashboard/activity` page renders all logged events as a chronological timeline with context-aware icons (e.g., lock for login, share icon for shares, trash for deletions) and localized timestamps displayed in the user's timezone.
*   **Zero-Knowledge Integrity**: Logging occurs server-side based on event triggers. The system never logs raw file content, AES keys, or any decrypted data.

### 9. Real-Time Notifications
*   The notification bell icon in the dashboard header dynamically detects new shared files on page load.
*   When a new file is shared with the user, a **teal notification dot** appears on the bell icon.
*   Clicking the bell opens a dropdown showing the notification message (who shared what). The dot clears after acknowledgment.
*   If no new notifications exist, the dropdown shows "No new notifications".

### 10. Secure Logout ("Lock Vault")
*   The "Lock Vault" button in the sidebar performs a secure logout by:
    1. Sending a `POST` request to `/api/logout` to formally log the "Account Logout" event in the activity timeline.
    2. Clearing all session storage (JWT token, RSA keys, user email, salt).
    3. Redirecting to the login page.

---

## 🛠️ Step-by-Step Data Flow

### The Registration Flow
1.  User enters their email and password.
2.  The browser generates a new **RSA Key Pair** (Public and Private).
3.  A unique **Salt** is generated.
4.  **PBKDF2** derives a "Master Key" from the password and salt.
5.  The **RSA Private Key** is encrypted with this Master Key.
6.  The email, bcrypt hashed password (for API authentication), Salt, Public Key, and **Encrypted Private Key** are sent to the Postgres database.
7.  The server uses its ECDSA Private Key to sign the Public Key and stores the `public_key_signature`.

### The Upload Flow
1.  A random **AES-256 Key** and **IV** are generated for the specific file.
2.  The file blob is encrypted with AES-GCM.
3.  The AES key is encrypted with the user's **RSA Public Key**.
4.  The encrypted file and the encrypted AES key are sent via a `POST` request and stored.
5.  An activity log entry "File Encrypted & Uploaded" is recorded.

### The Download Flow
1.  The user requests a download. The server returns the encrypted file blob and the encrypted AES key.
2.  The user provides their vault password, which locally unlocks their **RSA Private Key**.
3.  The browser decrypts the **AES Key** envelope using the Private Key.
4.  The browser decrypts the file data using the raw AES Key and triggers a client-side download.
5.  An activity log entry "File Decrypted & Downloaded" is recorded.

### The Folder Sharing Flow
1.  User opens a folder and clicks "Share Folder".
2.  The modal collects recipient email and the user's vault password.
3.  The frontend fetches the recipient's RSA Public Key + server signature and verifies it.
4.  For **each file** in the folder:
    - The file's encrypted AES key is fetched via a `HEAD` request.
    - The AES key is decrypted with the sender's RSA Private Key.
    - The AES key is re-encrypted with the recipient's verified RSA Public Key.
5.  All re-encrypted key blobs are sent to the backend in a single `POST /api/folders/<id>/share` request.
6.  The backend creates `shared_access` entries for each file + a `shared_folders` record.
7.  A "Folder Received" event is logged on the recipient's activity timeline.

### The Folder Direct Link Flow
1.  User opens a folder and clicks "Direct Link".
2.  The modal collects a 5-10 character link password and the user's vault password.
3.  For **each file** in the folder:
    - The AES key is decrypted with the sender's RSA Private Key.
    - A unique PBKDF2 salt + AES-GCM IV is generated per file.
    - The AES key is re-encrypted with the password-derived key.
4.  All encrypted key materials are sent to the backend, which creates a `shared_folder_links` record (5-min expiry) + `shared_folder_link_files` entries.
5.  When the recipient opens the link at `/share/folder/[id]`:
    - The backend returns all file metadata and **self-destructs** the link record.
    - The browser downloads each encrypted file blob individually.
    - Each file is decrypted client-side using the password.
    - All decrypted files are bundled into a ZIP using JSZip.
    - A single `.zip` file download is triggered.

---

## 💻 Tech Stack & Tooling

*   **Backend Interface**: Python (Flask) running as a RESTful API.
*   **Database**: PostgreSQL (with psycopg2).
*   **Authentication & Session**: Bcrypt (Passwords), PyOTP (MFA/TOTP), flask_jwt_extended (JWT).
*   **Frontend**: Next.js 16 (React), TypeScript, Tailwind CSS, Lucide Icons.
*   **UI/UX**: Modern glassmorphism design, responsive layouts, robust modal management, tabbed dashboard views, timeline-based activity logs.
*   **Security Protocols**: Web Crypto API (AES-GCM, RSA-OAEP, PBKDF2, ECDSA P-256).
*   **Client-Side Libraries**: JSZip (for folder ZIP assembly during direct share downloads).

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
├── frontend/                     # Next.js Application
│   ├── app/                      # App Router pages
│   │   ├── login/                # Login page with MFA support
│   │   ├── register/             # Registration page with key generation
│   │   ├── dashboard/            # Main vault dashboard
│   │   │   ├── page.tsx          # Dashboard with 4-tab system + folder management
│   │   │   ├── activity/         # Activity log timeline page
│   │   │   └── layout.tsx        # Dashboard layout with sidebar
│   │   ├── share/
│   │   │   ├── [id]/             # Single-file direct share download page
│   │   │   └── folder/[id]/      # Folder ZIP direct share download page
│   │   └── page.tsx              # Landing page
│   ├── components/               # Reusable UI React Components
│   │   ├── dashboard/
│   │   │   ├── header.tsx        # Dashboard header with notification bell
│   │   │   ├── sidebar.tsx       # Sidebar with dynamic user email + Lock Vault
│   │   │   ├── file-list.tsx     # File listing component
│   │   │   ├── upload-zone.tsx   # Drag-and-drop encrypted upload zone
│   │   │   ├── share-modal.tsx   # Single-file internal share modal
│   │   │   ├── direct-link-modal.tsx      # Single-file direct link modal
│   │   │   ├── folder-grid.tsx            # Folder card grid with shared badges
│   │   │   ├── create-folder-modal.tsx    # New folder creation modal
│   │   │   ├── add-files-modal.tsx        # File picker for adding to folders
│   │   │   ├── share-folder-modal.tsx     # Folder internal share modal (batch RSA)
│   │   │   ├── direct-folder-link-modal.tsx # Folder direct link modal (batch password)
│   │   │   └── password-modal.tsx         # Vault password unlock modal
│   │   └── ...                   # Auth components, particle mesh, etc.
│   ├── lib/
│   │   ├── crypto.ts             # Core cryptography logic (AES, RSA, PBKDF2, ECDSA verify)
│   │   ├── api.ts                # authFetch helper with JWT injection
│   │   └── utils.ts              # Utility functions
│   └── package.json              # Node.js dependencies (includes jszip)
└── .gitignore                    # Excludes .env, venv, node_modules, etc.
```

---

## 🗄️ Database Tables

| Table | Purpose |
|-------|---------|
| `users` | Stores email, bcrypt password hash, salt, RSA public key (JWK), encrypted RSA private key, MFA secret, and `public_key_signature` |
| `files` | Stores `user_id`, `original_filename`, `encrypted_data` (AES-GCM blob), `encrypted_aes_key`, and `created_at` |
| `shared_access` | Maps `file_id` → `recipient_email` with the re-encrypted AES key for internal sharing |
| `shared_files` | Stores ephemeral direct share links with UUID `share_id`, password-encrypted AES keys, salt/IV, and `expires_at` |
| `folders` | Stores `user_id`, folder `name`, and `created_at` |
| `folder_files` | Join table mapping `folder_id` → `file_id` with a `UNIQUE(folder_id, file_id)` constraint |
| `shared_folders` | Records folder shares: `folder_id`, `owner_id`, `recipient_email`, `folder_name` |
| `shared_folder_links` | Ephemeral folder direct links: UUID `share_id`, `folder_name`, `expires_at` |
| `shared_folder_link_files` | Per-file crypto materials for folder direct links: `share_id`, `file_id`, `salt_id`, `encrypted_aes_key` |
| `activity_logs` | Audit trail: `user_id`, `action`, `details`, `created_at` |
