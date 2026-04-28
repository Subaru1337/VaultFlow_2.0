"use client"

import { useState } from 'react'
import { Check } from 'lucide-react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { getOrUnlockPrivateKey, hexToArrayBuffer, arrayBufferToHex, verifyServerSignature } from '@/lib/crypto'
import { authFetch } from '@/lib/api'

interface FileItem {
  id: string
  name: string
  owner: string
  type: string
  uploadedAt: string
  source?: string
}

interface BulkShareModalProps {
  isOpen: boolean
  onClose: () => void
  selectedFiles: FileItem[]
  onShared: (shared: number, skipped: number) => void
}

export function BulkShareModal({ isOpen, onClose, selectedFiles, onShared }: BulkShareModalProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')

  const handleShare = async () => {
    if (!email || !password || selectedFiles.length === 0) {
      setError('Email and your Vault password are required')
      return
    }

    if (!email.includes('@')) {
      setError('Please enter a valid email')
      return
    }

    setLoading(true)
    setError('')
    setProgress('Initializing...')

    try {
      // Filter only owned files
      const filesToShare = selectedFiles.filter(f => f.source === 'owned')
      const skippedNotOwned = selectedFiles.length - filesToShare.length

      if (filesToShare.length === 0) {
        throw new Error('None of the selected files can be shared (you must own them).')
      }

      setProgress('Fetching recipient public key...')
      const keyResp = await fetch(`/api/flask/public-key?email=${encodeURIComponent(email)}`);
      const keyData = await keyResp.json();
      if (!keyResp.ok || !keyData.public_key) throw new Error(keyData.message || 'Recipient not found or has no public key');
      
      if (!keyData.public_key_signature) {
        throw new Error('Public key signature missing. Aborting.');
      }

      const recipientPublicJwk = JSON.parse(keyData.public_key);

      // Verify signature and import recipient public key concurrently
      const [isValid, recipientPubKey] = await Promise.all([
        verifyServerSignature(keyData.public_key, keyData.public_key_signature),
        window.crypto.subtle.importKey('jwk', recipientPublicJwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
      ]);
      if (!isValid) {
        throw new Error('Public key verification failed! Aborting.');
      }

      setProgress('Unlocking your vault...')
      const userSalt = sessionStorage.getItem('userSalt');
      const rsaPrivateKeyEncHex = sessionStorage.getItem('rsaPrivateKeyEnc');
      if (!userSalt || !rsaPrivateKeyEncHex) throw new Error("Please log in again.");
      
      const rsaPrivKey = await getOrUnlockPrivateKey(password, userSalt, rsaPrivateKeyEncHex);

      // Batch-fetch all encrypted AES keys in a single request (replaces N HEAD calls)
      setProgress('Fetching file keys...')
      const batchResp = await authFetch('/api/flask/api/files/keys/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: filesToShare.map((f: any) => f.id) })
      });
      if (!batchResp.ok) throw new Error('Failed to fetch file keys');
      const keyMap: Record<string, string> = await batchResp.json();

      // Decrypt + re-encrypt each key in parallel
      let completed = 0;
      const payloadPromises = filesToShare.map(async (file: any) => {
        try {
          const userEncryptedAesKeyHex = keyMap[String(file.id)];
          if (!userEncryptedAesKeyHex) return null;

          const encAesKeyBuffer = hexToArrayBuffer(userEncryptedAesKeyHex);
          const rawAesKey = await window.crypto.subtle.decrypt({ name: "RSA-OAEP" }, rsaPrivKey, encAesKeyBuffer);

          const recipientEncryptedAesKeyBuffer = await window.crypto.subtle.encrypt({ name: "RSA-OAEP" }, recipientPubKey, rawAesKey);
          const recipientEncryptedAesKeyHex = arrayBufferToHex(recipientEncryptedAesKeyBuffer);

          completed++;
          setProgress(`Processed ${completed} of ${filesToShare.length}...`);

          return {
            fileId: file.id,
            encryptedAesKey: recipientEncryptedAesKeyHex
          };
        } catch (err) {
          console.error(`Error processing file ${file.id}`, err);
          return null;
        }
      });
      
      const payloadResults = await Promise.all(payloadPromises);
      const payloadFiles = payloadResults.filter(Boolean);

      if (payloadFiles.length === 0) {
        throw new Error('Failed to process any files for sharing.');
      }

      setProgress('Sending share request...')
      const shareResp = await authFetch('/api/flask/api/share/bulk', { 
        method: 'POST', 
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          recipientEmail: email,
          files: payloadFiles
        })
      });
      
      const shareResult = await shareResp.json();
      if (!shareResp.ok) throw new Error(shareResult.message || 'Failed to share');

      onShared(shareResult.shared, shareResult.skipped + skippedNotOwned)
      onClose()
    } catch (e: any) {
      setError(e.message || 'An error occurred during sharing')
    } finally {
      setLoading(false)
      setProgress('')
      setPassword('') // Clear password immediately
    }
  }

  const handleClose = () => {
    setEmail('')
    setPassword('')
    setError('')
    setProgress('')
    onClose()
  }

  const ownedFiles = selectedFiles.filter(f => f.source === 'owned')

  return (
    <Modal isOpen={isOpen} onClose={handleClose}>
      <h2 className="text-xl font-semibold mb-2">Bulk Share Files</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Sharing {ownedFiles.length} owned file(s).
        {selectedFiles.length > ownedFiles.length && ` (${selectedFiles.length - ownedFiles.length} skipped)`}
      </p>

      <div className="space-y-4">
        <AuthInput
          label="RECIPIENT EMAIL"
          type="email"
          placeholder="colleague@company.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          error={error && !email ? 'Required' : ''}
          disabled={loading}
        />

        <AuthInput
          label="YOUR VAULT PASSWORD"
          type="password"
          placeholder="To authorize sharing"
          value={password}
          onChange={e => setPassword(e.target.value)}
          error={error && email ? error : ''}
          onKeyDown={e => e.key === 'Enter' && handleShare()}
          disabled={loading}
        />

        {progress && (
          <p className="text-sm text-primary animate-pulse">{progress}</p>
        )}

        <div className="flex gap-3 mt-6">
          <AuthButton variant="secondary" onClick={handleClose} disabled={loading}>
            Cancel
          </AuthButton>
          <AuthButton variant="violet" onClick={handleShare} loading={loading}>
            Share Securely
          </AuthButton>
        </div>
      </div>
    </Modal>
  )
}
