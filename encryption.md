VaultFlow_2.0 codebase, all encryption and decryption operations are performed client-side (in the browser) using the Web Crypto API (window.crypto.subtle).

Here are the specific files where encryption and decryption happen:

1. templates/dashboard.html
This is the main hub for cryptographic operations once a user is logged in. It handles:

File Encryption (Upload): Generates a random AES-256-GCM key to encrypt files before uploading.
Key Encryption: Encrypts the AES key using the user's RSA Public Key (RSA-OAEP) so only they can decrypt it later.
File Decryption (Download): Decrypts the AES key using the user's RSA Private Key, and then decrypts the downloaded file to its original state.
User-to-User Sharing: Decrypts the raw AES key of a file and re-encrypts it using the recipient's RSA Public Key.
Direct Link Sharing: Encrypts the raw AES key using a temporary password-derived AES key for 5-minute self-destructing links.
2. templates/index.html
This file handles the cryptography surrounding user registration and authentication:

RSA Key Generation: Generates a new RSA Key Pair (publicKey and privateKey) when a user signs up.
Private Key Encryption: Derives an AES key from the user's master password (using PBKDF2) to securely encrypt their RSA private key before sending it to the server for storage.
3. templates/share.html
This file is dedicated to handling the "Direct Share" decryption process for guest users:

Direct Share Decryption: Derives an AES key from the password provided by the guest (via PBKDF2), decrypts the shared raw file AES key, and then decrypts the actual file content for download.
Summary
The backend (like app.py) never performs encryption or decryption of file data; it only handles secure storage of encrypted blobs and routing, maintaining a true zero-knowledge architecture.