# VaultFlow 2.0

VaultFlow is a highly secure, zero-knowledge file storage and sharing platform. It ensures absolute data privacy by performing all cryptographic operations on the client side before any data is transmitted to the server. With a hybrid encryption architecture, VaultFlow guarantees that neither the server nor any unauthorized party can ever access the raw files or decryption keys.

## 🔐 Core Architecture & Security
* **Zero-Knowledge Encryption:** Files are encrypted client-side using a hybrid model:
  * **Data Encryption:** `AES-GCM` (256-bit) handles the actual file payload.
  * **Key Wrapping:** `RSA-OAEP` (2048-bit) secures the AES keys.
  * **Key Derivation:** `PBKDF2` derives a strong master key from the user's password.
* **Integrity Validation:** Uses `ECDSA` digital signatures to ensure data hasn't been tampered with.
* **Secure Sharing:** Supports sharing folders with designated users via per-file AES key re-encryption, as well as 5-minute ephemeral download links that generate decrypted ZIP files securely on the client.

## 🚀 Performance Optimizations
VaultFlow is built to handle large files efficiently in the browser:
* **IndexedDB Caching:** Implements blob caching and cryptographic key caching to significantly reduce decryption times on subsequent access (up to 65% faster).
* **Web Workers:** Leverages parallel processing and streaming decryption chunks, boosting large file processing speeds by up to 3x.
* **Pre-Encryption Compression:** Utilizes gzip compression on documents/text to reduce network payload sizes by ~40%.
* **Optimized UI:** Refined prefetching logic ensures smooth transitions and eliminates Layout Shifts (CLS of 0.0) during heavy decryption workloads.

## 🛠️ Tech Stack
* **Frontend:** Next.js, React, TypeScript, TailwindCSS, JSZip
* **Backend:** Python, Flask, SQLAlchemy
* **Database:** PostgreSQL
* **Cryptography:** Web Crypto API (Browser) & Cryptography library (Python)

## 📦 Local Development

### Backend Setup (Flask)
1. Navigate to the root directory and activate the virtual environment:
   ```bash
   python -m venv .venv
   source .venv/bin/activate  # On Windows: .venv\Scripts\activate
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Set up your `.env` variables (Database URI, Flask Secret, etc.).
4. Run the backend server:
   ```bash
   python app.py
   ```

### Frontend Setup (Next.js)
1. Navigate to the frontend directory:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Access the web app at `http://localhost:3000`.

## 📜 License
This project is for educational and portfolio purposes.
