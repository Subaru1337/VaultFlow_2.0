export const hexToArrayBuffer = (hex: string): ArrayBuffer => {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes.buffer;
};

export const arrayBufferToHex = (buffer: ArrayBuffer | Uint8Array): string => {
  return Array.prototype.map
    .call(new Uint8Array(buffer), (x) => ('00' + x.toString(16)).slice(-2))
    .join('');
};

export function generateRandomSalt(): string {
  const a = new Uint8Array(16);
  window.crypto.getRandomValues(a);
  return arrayBufferToHex(a);
}

export async function deriveKey(password: string, saltHex: string, iterations = 390000): Promise<CryptoKey> {
  const pwBuf = new TextEncoder().encode(password);
  const saltBuf = hexToArrayBuffer(saltHex);
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    pwBuf,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations: iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

let _cachedPrivateKey: CryptoKey | null = null;
let _cacheExpiry: number = 0;
const PRIVATE_KEY_CACHE_TTL = 15 * 60 * 1000; // 15 minutes

export async function unlockRsaPrivateKey(password: string, userSalt: string, rsaPrivateKeyEncHex: string): Promise<CryptoKey> {
  const aesKey = await deriveKey(password, userSalt);
  const encPrivKeyBuf = hexToArrayBuffer(rsaPrivateKeyEncHex);
  const ivPriv = encPrivKeyBuf.slice(0, 12);
  const dataPriv = encPrivKeyBuf.slice(12);

  try {
    const decPrivKeyBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivPriv },
      aesKey,
      dataPriv
    );
    const rsaPrivKeyJwk = JSON.parse(new TextDecoder().decode(decPrivKeyBuf));
    return await window.crypto.subtle.importKey(
      "jwk",
      rsaPrivKeyJwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"]
    );
  } catch (e) {
    throw new Error("Incorrect password.");
  }
}

export async function getOrUnlockPrivateKey(
  vaultPassword: string,
  userSalt: string,
  rsaPrivateKeyEncHex: string
): Promise<CryptoKey> {
  // Always derive and decrypt the key to enforce strict password verification
  return await unlockRsaPrivateKey(vaultPassword, userSalt, rsaPrivateKeyEncHex);
}

export function clearPrivateKeyCache(): void {
  _cachedPrivateKey = null;
  _cacheExpiry = 0;
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// Module-level ECDSA verify key cache — the server signing key never changes,
// so we import it once per page load and reuse it on every subsequent call.
let _cachedVerifyKey: CryptoKey | null = null;

async function getVerifyKey(): Promise<CryptoKey> {
  if (_cachedVerifyKey) return _cachedVerifyKey;

  const serverKeyJwkStr = process.env.NEXT_PUBLIC_SERVER_VERIFY_KEY;
  if (!serverKeyJwkStr) {
    throw new Error('Server verification key is missing from configuration.');
  }

  const serverJwk = JSON.parse(serverKeyJwkStr);
  _cachedVerifyKey = await window.crypto.subtle.importKey(
    'jwk',
    serverJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
  return _cachedVerifyKey;
}

export async function verifyServerSignature(dataString: string, signatureBase64: string): Promise<boolean> {
  const verifyKey = await getVerifyKey();

  const signatureBuffer = base64ToArrayBuffer(signatureBase64);
  const dataBuffer = new TextEncoder().encode(dataString);

  return await window.crypto.subtle.verify(
    { name: 'ECDSA', hash: { name: 'SHA-256' } },
    verifyKey,
    signatureBuffer,
    dataBuffer
  );
}

const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB

export async function uploadInChunks(
  encryptedData: ArrayBuffer,
  encryptedAesKey: string,
  filename: string,
  token: string,
  onProgress: (percent: number) => void
): Promise<{ fileId: string; filename: string }> {
  const uploadId = crypto.randomUUID();
  const totalChunks = Math.ceil(encryptedData.byteLength / CHUNK_SIZE);

  let lastResponse: Response | null = null;

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, encryptedData.byteLength);
    const chunk = encryptedData.slice(start, end);

    const formData = new FormData();
    formData.append('chunk', new Blob([chunk]));
    formData.append('uploadId', uploadId);
    formData.append('chunkIndex', String(i));
    formData.append('totalChunks', String(totalChunks));

    // Only include file metadata on the final chunk
    if (i === totalChunks - 1) {
      formData.append('filename', filename);
      formData.append('encryptedAesKey', encryptedAesKey);
    }

    const resp = await fetch('/api/flask/api/files/upload-chunk', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || `Chunk ${i + 1}/${totalChunks} failed`);
    }

    lastResponse = resp;
    onProgress((i + 1) / totalChunks);
  }

  const result = await lastResponse!.json();
  return { fileId: result.fileId, filename: result.filename };
}
