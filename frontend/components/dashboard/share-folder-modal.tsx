"use client"

import { useState } from 'react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { authFetch } from '@/lib/api'
import { getOrUnlockPrivateKey, hexToArrayBuffer, arrayBufferToHex, verifyServerSignature } from '@/lib/crypto'

interface ShareFolderModalProps {
  isOpen: boolean
  onClose: () => void
  folderId: number
  folderName: string
}

export function ShareFolderModal({ isOpen, onClose, folderId, folderName }: ShareFolderModalProps) {
  const [recipientEmail, setRecipientEmail] = useState('')
  const [vaultPassword, setVaultPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  const handleShare = async () => {
    if (!recipientEmail || !vaultPassword) {
      setError('Both fields are required')
      return
    }
    setLoading(true)
    setError('')

    try {
      // 1. Fetch recipient's public key
      const pubKeyResp = await fetch(`/api/flask/public-key?email=${encodeURIComponent(recipientEmail)}`)
      const pubKeyData = await pubKeyResp.json()
      if (!pubKeyResp.ok) throw new Error(pubKeyData.message || 'User not found')

      const recipientPublicJwk = JSON.parse(pubKeyData.public_key)

      // 2. Verify server signature and import recipient public key concurrently
      const [isValid, recipPubKey] = await Promise.all([
        verifyServerSignature(pubKeyData.public_key, pubKeyData.public_key_signature),
        window.crypto.subtle.importKey('jwk', recipientPublicJwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
      ])
      if (!isValid) throw new Error('Public key verification failed. Aborting.')

      // 3. Unlock own RSA private key
      const userSalt = sessionStorage.getItem('userSalt')
      const rsaPrivateKeyEncHex = sessionStorage.getItem('rsaPrivateKeyEnc')
      if (!userSalt || !rsaPrivateKeyEncHex) throw new Error('Please log in again.')
      const rsaPrivKey = await getOrUnlockPrivateKey(vaultPassword, userSalt, rsaPrivateKeyEncHex)

      // 5. Fetch folder files
      const filesResp = await authFetch(`/api/flask/api/folders/${folderId}/files`)
      if (!filesResp.ok) throw new Error('Could not fetch folder files')
      const folderFiles = await filesResp.json()
      if (folderFiles.length === 0) throw new Error('Folder is empty. Nothing to share.')

      if (folderFiles.some((f: any) => f.source === 'shared')) {
        throw new Error('This folder contains shared files and cannot be shared. You can only share folders containing files you own.')
      }

      // 6. Batch-fetch all encrypted AES keys in a single request (replaces N HEAD calls)
      const batchResp = await authFetch('/api/flask/api/files/keys/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: folderFiles.map((f: any) => f.id) })
      })
      if (!batchResp.ok) throw new Error('Could not fetch file keys')
      const keyMap: Record<string, string> = await batchResp.json()

      // 7. Decrypt + re-encrypt each AES key in parallel
      const fileKeysPromises = folderFiles.map(async (file: any) => {
        try {
          const encAesKeyHex = keyMap[String(file.id)]
          if (!encAesKeyHex) return null

          const encAesKeyBuffer = hexToArrayBuffer(encAesKeyHex)
          const rawAesKey = await window.crypto.subtle.decrypt({ name: 'RSA-OAEP' }, rsaPrivKey, encAesKeyBuffer)
          const reEncryptedAesKey = await window.crypto.subtle.encrypt({ name: 'RSA-OAEP' }, recipPubKey, rawAesKey)

          return { file_id: file.id, encrypted_aes_key: arrayBufferToHex(reEncryptedAesKey) }
        } catch (err) {
          console.error(`Failed to process file ${file.id}`, err)
          return null
        }
      })
      
      const fileKeysResults = await Promise.all(fileKeysPromises)
      const fileKeys = fileKeysResults.filter(Boolean)

      if (fileKeys.length === 0) throw new Error('Could not process any files.')

      // 7. Send to backend
      const resp = await authFetch(`/api/flask/api/folders/${folderId}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient_email: recipientEmail, file_keys: fileKeys })
      })

      if (!resp.ok) {
        const res = await resp.json()
        throw new Error(res.message || 'Sharing failed.')
      }

      setSuccess(true)
    } catch (e: any) {
      setError(e.message || 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    setRecipientEmail('')
    setVaultPassword('')
    setError('')
    setSuccess(false)
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose}>
      {success ? (
        <div className="text-center animate-in fade-in duration-300">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
            <span className="text-emerald-500 text-2xl">✓</span>
          </div>
          <h2 className="text-xl font-semibold mb-2">Folder Shared!</h2>
          <p className="text-sm text-muted-foreground">
            Folder &apos;{folderName}&apos; has been securely shared with {recipientEmail}
          </p>
        </div>
      ) : (
        <>
          <h2 className="text-xl font-semibold mb-2">Share Folder</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Sharing: <span className="text-foreground font-mono">{folderName}</span>
          </p>
          <div className="space-y-4">
            <AuthInput
              label="RECIPIENT EMAIL"
              placeholder="user@example.com"
              type="email"
              value={recipientEmail}
              onChange={e => setRecipientEmail(e.target.value)}
              error=""
            />
            <AuthInput
              label="YOUR VAULT PASSWORD"
              placeholder="To authorize sharing"
              value={vaultPassword}
              onChange={e => setVaultPassword(e.target.value)}
              showPasswordToggle
              error={error}
              onKeyDown={e => e.key === 'Enter' && handleShare()}
            />
            <div className="flex gap-3">
              <AuthButton variant="secondary" onClick={handleClose}>Cancel</AuthButton>
              <AuthButton onClick={handleShare} loading={loading}>Share Folder</AuthButton>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
