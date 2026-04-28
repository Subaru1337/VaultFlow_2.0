"use client"

import { useState } from 'react'
import { Check } from 'lucide-react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { getOrUnlockPrivateKey, hexToArrayBuffer, arrayBufferToHex, verifyServerSignature } from '@/lib/crypto'
import { authFetch } from '@/lib/api'

interface ShareModalProps {
  isOpen: boolean
  onClose: () => void
  file: { id: string; name: string } | null
}

export function ShareModal({ isOpen, onClose, file }: ShareModalProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  const handleShare = async () => {
    if (!email || !password || !file) {
      setError('Email and your Vault password are required')
      return
    }

    if (!email.includes('@')) {
      setError('Please enter a valid email')
      return
    }

    setLoading(true)
    setError('')

    try {
      // 1. Fetch recipient's public key, then verify + import in parallel
      const keyResp = await fetch(`/api/flask/public-key?email=${encodeURIComponent(email)}`);
      const keyData = await keyResp.json();
      if (!keyResp.ok || !keyData.public_key) throw new Error(keyData.message || 'Recipient not found or has no public key');
      
      if (!keyData.public_key_signature) {
        throw new Error('Public key signature missing. Possible security risk. Sharing aborted.');
      }

      const recipientPublicJwk = JSON.parse(keyData.public_key);

      // Verify signature and import recipient public key concurrently — independent operations
      const [isValid, recipientPubKey] = await Promise.all([
        verifyServerSignature(keyData.public_key, keyData.public_key_signature),
        window.crypto.subtle.importKey('jwk', recipientPublicJwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
      ]);
      if (!isValid) {
        throw new Error('Public key verification failed! The key may have been tampered with. Sharing aborted.');
      }

      // 2. Fetch original AES key from HEAD request
      const fileResp = await authFetch(`/api/flask/download/${file.id}`, { method: 'HEAD' });
      if (!fileResp.ok) throw new Error('Could not fetch file info');
      const userEncryptedAesKeyHex = fileResp.headers.get('X-Encrypted-AES-Key');
      if (!userEncryptedAesKeyHex) throw new Error('Could not get AES key for file');

      // 3. Unlock RSA private key
      const userSalt = sessionStorage.getItem('userSalt');
      const rsaPrivateKeyEncHex = sessionStorage.getItem('rsaPrivateKeyEnc');
      if (!userSalt || !rsaPrivateKeyEncHex) throw new Error("Please log in again.");
      
      const rsaPrivKey = await getOrUnlockPrivateKey(password, userSalt, rsaPrivateKeyEncHex);

      // 4. Decrypt original AES key, then re-encrypt with recipient's key
      const encAesKeyBuffer = hexToArrayBuffer(userEncryptedAesKeyHex);
      const rawAesKey = await window.crypto.subtle.decrypt({ name: "RSA-OAEP" }, rsaPrivKey, encAesKeyBuffer);

      // 5. Encrypt AES key with recipient's public key
      const recipientEncryptedAesKeyBuffer = await window.crypto.subtle.encrypt({ name: "RSA-OAEP" }, recipientPubKey, rawAesKey);
      const recipientEncryptedAesKeyHex = arrayBufferToHex(recipientEncryptedAesKeyBuffer);

      // 6. Send to create-share
      const formData = new FormData();
      formData.append('file_id', file.id);
      formData.append('recipient_email', email);
      formData.append('encrypted_aes_key', recipientEncryptedAesKeyHex);

      const shareResp = await authFetch('/api/flask/create-share', { method: 'POST', body: formData });
      const shareResult = await shareResp.json();

      if (!shareResp.ok) throw new Error(shareResult.message || 'Failed to share');

      setSuccess(true)
    } catch (e: any) {
      setError(e.message || 'An error occurred during sharing')
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    setEmail('')
    setPassword('')
    setError('')
    setSuccess(false)
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose}>
      {success ? (
        <div className="text-center py-4 animate-in fade-in zoom-in duration-300">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-emerald-500" />
          </div>
          <h2 className="text-xl font-semibold mb-2">File shared securely</h2>
          <p className="text-muted-foreground text-sm">
            Shared with {email}
          </p>
          <AuthButton className="mt-6" onClick={handleClose}>
            Done
          </AuthButton>
        </div>
      ) : (
        <>
          <h2 className="text-xl font-semibold mb-2">Share Encrypted File</h2>
          <p className="text-sm text-muted-foreground mb-2">
            Sharing: <span className="text-foreground font-mono">{file?.name}</span>
          </p>
          <p className="text-xs text-muted-foreground mb-6">
            The file will be re-encrypted with their public key. VaultFlow cannot read it.
          </p>

          <div className="space-y-4">
            <AuthInput
              label="RECIPIENT EMAIL"
              type="email"
              placeholder="colleague@company.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              error={error && !email ? 'Required' : ''}
            />

            <AuthInput
              label="YOUR VAULT PASSWORD"
              type="password"
              placeholder="To authorize sharing"
              value={password}
              onChange={e => setPassword(e.target.value)}
              error={error && email ? error : ''}
              onKeyDown={e => e.key === 'Enter' && handleShare()}
            />

            <div className="flex gap-3">
              <AuthButton variant="secondary" onClick={handleClose}>
                Cancel
              </AuthButton>
              <AuthButton variant="violet" onClick={handleShare} loading={loading}>
                Share Securely
              </AuthButton>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
