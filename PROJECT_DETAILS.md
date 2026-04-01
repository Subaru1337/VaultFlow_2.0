# VaultFlow - Zero-Knowledge File Encryption Platform

VaultFlow is a high-security, zero-knowledge file storage and sharing platform. Built with a "privacy-first" architecture, it ensures that sensitive data remains encrypted from the moment it leaves the user's browser until it is safely back in the user's hands.

## 🚀 Key Features

### 1. Zero-Knowledge Architecture
VaultFlow operates on a zero-knowledge principle. This means the server stores your files but **cannot read them**. All encryption and decryption happen locally in your browser using the Web Crypto API.

### 2. Hybrid Encryption System
To balance performance and security, VaultFlow uses a hybrid encryption model:
*   **AES-GCM (256-bit)**: Used for high-speed encryption of the actual file data.
*   **RSA-OAEP (2048-bit)**: Used to securely wrap the AES keys. This allows for secure file sharing without needing to share your master password.

### 3. Secure File Sharing
Share files with other VaultFlow users securely. When you share a file:
1.  The system retrieves the recipient's **RSA Public Key**.
2.  Your browser decrypts the file's **AES Key** using your private key.
3.  The AES key is re-encrypted using the **recipient's Public Key**.
4.  The recipient can then decrypt the file using their own private key.

### 4. Multi-Factor Authentication (MFA)
Protect your account beyond just a password. VaultFlow supports **TOTP (Time-based One-Time Passwords)**, compatible with Google Authenticator, Authy, and other standard MFA apps.

### 5. Direct File Sharing (Ephemeral Links)
VaultFlow allows creating 5-minute self-destructing, password-protected links for direct file sharing. These ephemeral links ensure that files are securely transmitted and automatically destroyed upon access or expiration, maintaining strict access control without requiring the recipient to have an account.

### 6. Secure Key Derivation
Your vault's security is tied to your password. We use **PBKDF2** (Password-Based Key Derivation Function 2) with **390,000 iterations** to derive a strong encryption key from your password, making brute-force attacks significantly harder.

---

## 🛠️ How It Works

### The Registration Flow
1.  User enters their email and password.
2.  The browser generates a new **RSA Key Pair** (Public and Private).
3.  A unique **Salt** is generated.
4.  **PBKDF2** derives a "Master Key" from the password and salt.
5.  The **RSA Private Key** is encrypted with this Master Key.
6.  The email, hashed password (for auth), Salt, Public Key, and **Encrypted Private Key** are sent to the server.

### The Upload Flow
1.  A random **AES-256 Key** is generated for the specific file.
2.  The file is encrypted with AES-GCM.
3.  The AES key is encrypted with the user's **RSA Public Key**.
4.  The encrypted file and the encrypted AES key are uploaded to the server.

### The Download Flow
1.  The server sends the encrypted file blob and the encrypted AES key.
2.  The user provides their password to unlock their **RSA Private Key**.
3.  The browser decrypts the **AES Key** using the Private Key.
4.  The browser decrypts the file data using the AES Key.

---

## 💻 Tech Stack

*   **Backend**: Python (Flask)
*   **Database**: PostgreSQL
*   **Authentication**: Bcrypt (Passwords), PyOTP (MFA)
*   **Frontend**: JavaScript (Web Crypto API), Tailwind CSS
*   **Security Protocols**: AES-GCM, RSA-OAEP, PBKDF2, TOTP

---

## 📁 Project Structure

```text
VaultFlow/
├── app.py                   # Main Flask application & API routes
├── schema.sql               # PostgreSQL database schema
├── templates/               # UI components
│   ├── index.html           # Landing & Authentication
│   ├── dashboard.html       # File Management & Encryption Engine
│   └── share.html           # Shared Link Landing & Direct Share Interface
├── requirements.txt         # Python dependencies
├── .env                     # Configuration & Environment variables
├── .gitignore               # Git ignore rules
├── alter_db.py              # Database migration tool
├── alter_db_hybrid.py       # Database migration for Hybrid Encryption
└── alter_db_direct_share.py # Database migration for Direct Share
```
