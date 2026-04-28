"use client"

import { useState, useEffect } from 'react'
import { Clock, Copy, Check } from 'lucide-react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { getOrUnlockPrivateKey, hexToArrayBuffer, arrayBufferToHex } from '@/lib/crypto'
import { authFetch } from '@/lib/api'

interface DirectFolderLinkModalProps {
  isOpen: boolean
  onClose: () => void
  folderId: number
  folderName: string
}

export function DirectFolderLinkModal({ isOpen, onClose, folderId, folderName }: DirectFolderLinkModalProps) {
  const [linkPassword, setLinkPassword] = useState('')
  const [vaultPassword, setVaultPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [generatedLink, setGeneratedLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [timeRemaining, setTimeRemaining] = useState(300)

  useEffect(() => {
    let interval: NodeJS.Timeout
    if (generatedLink && timeRemaining > 0) {
      interval = setInterval(() => setTimeRemaining(t => t - 1), 1000)
    }
    return () => clearInterval(interval)
  }, [generatedLink, timeRemaining])

  const handleGenerate = async () => {
    if (!linkPassword || !vaultPassword) {
      setError('Both passwords are required')
      return
    }
    if (linkPassword.length < 5 || linkPassword.length > 10) {
      setError('Link password must be 5-10 characters')
      return
    }

    setLoading(true)
    setError('')

    try {
      // 1. Unlock RSA private key
      const userSalt = sessionStorage.getItem('userSalt')
      const rsaPrivateKeyEncHex = sessionStorage.getItem('rsaPrivateKeyEnc')
      if (!userSalt || !rsaPrivateKeyEncHex) throw new Error('Please log in again.')
      const rsaPrivKey = await getOrUnlockPrivateKey(vaultPassword, userSalt, rsaPrivateKeyEncHex)

      // 2. Fetch folder files
      const filesResp = await authFetch(`/api/flask/api/folders/${folderId}/files`)
      if (!filesResp.ok) throw new Error('Could not fetch folder files')
      const folderFiles = await filesResp.json()
      if (folderFiles.length === 0) throw new Error('Folder is empty.')
      
      if (folderFiles.some((f: any) => f.source === 'shared')) {
        throw new Error('This folder contains shared files and cannot be shared. You can only share folders containing files you own.')
      }

      // 3. Batch-fetch all AES keys in one request (replaces N HEAD calls)
      const batchResp = await authFetch('/api/flask/api/files/keys/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: folderFiles.map((f: any) => f.id) })
      })
      if (!batchResp.ok) throw new Error('Could not fetch file keys')
      const keyMap: Record<string, string> = await batchResp.json()

      // 4. For each file: decrypt AES key, re-encrypt with link password
      const encoder = new TextEncoder()
      const passwordKey = await window.crypto.subtle.importKey('raw', encoder.encode(linkPassword), { name: 'PBKDF2' }, false, ['deriveKey'])

      const fileKeysPromises = folderFiles.map(async (file: any) => {
        try {
          const encAesKeyHex = keyMap[String(file.id)]
          if (!encAesKeyHex) return null

          const encAesKeyBuffer = hexToArrayBuffer(encAesKeyHex)
          const rawAesKey = await window.crypto.subtle.decrypt({ name: 'RSA-OAEP' }, rsaPrivKey, encAesKeyBuffer)

          // Derive per-file link key with unique salt
          const linkSalt = window.crypto.getRandomValues(new Uint8Array(16))
          const linkAesKey = await window.crypto.subtle.deriveKey(
            { name: 'PBKDF2', salt: linkSalt, iterations: 100000, hash: 'SHA-256' },
            passwordKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']
          )
          const linkIv = window.crypto.getRandomValues(new Uint8Array(12))
          const linkEncryptedRawAesKeyBuffer = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: linkIv }, linkAesKey, rawAesKey)

          return {
            file_id: file.id,
            salt_id: `${arrayBufferToHex(linkIv)}:${arrayBufferToHex(linkSalt)}`,
            encrypted_aes_key: arrayBufferToHex(linkEncryptedRawAesKeyBuffer)
          }
        } catch (err) {
          console.error(`Failed to process file ${file.id}`, err)
          return null
        }
      })
      
      const fileKeysResults = await Promise.all(fileKeysPromises)
      const fileKeys = fileKeysResults.filter(Boolean)

      if (fileKeys.length === 0) throw new Error('Could not process files.')

      // 4. Send to backend
      const resp = await authFetch(`/api/flask/api/folders/${folderId}/direct-share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_keys: fileKeys })
      })
      const result = await resp.json()
      if (!resp.ok) throw new Error(result.message || 'Failed')

      setGeneratedLink(`${window.location.origin}/share/folder/${result.link_id}`)
      setTimeRemaining(300)
    } catch (e: any) {
      setError(e.message || 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(generatedLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleClose = () => {
    setLinkPassword('')
    setVaultPassword('')
    setError('')
    setGeneratedLink('')
    setCopied(false)
    setTimeRemaining(300)
    onClose()
  }

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`

  return (
    <Modal isOpen={isOpen} onClose={handleClose}>
      {generatedLink ? (
        <div className="animate-in fade-in duration-300">
          <h2 className="text-xl font-semibold mb-2">Folder Link Generated</h2>
          <div className="flex items-center gap-2 text-amber-500 text-sm mb-4">
            <Clock size={16} />
            <span className="font-mono">Expires in {formatTime(timeRemaining)}</span>
          </div>
          <div className="space-y-4">
            <input type="text" value={generatedLink} readOnly
              className="w-full px-4 py-3 rounded-lg font-mono text-sm bg-[#0D1117] border border-white/10" />
            <AuthButton variant="amber" onClick={handleCopy}>
              {copied ? <span className="flex items-center gap-2"><Check size={16} /> Copied!</span>
                      : <span className="flex items-center gap-2"><Copy size={16} /> Copy Link</span>}
            </AuthButton>
            <p className="text-xs text-muted-foreground text-center">
              Recipient will download a ZIP file with all folder contents.
            </p>
          </div>
        </div>
      ) : (
        <>
          <h2 className="text-xl font-semibold mb-2">Create Folder Link</h2>
          <p className="text-sm text-muted-foreground mb-2">
            Folder: <span className="text-foreground font-mono">{folderName}</span>
          </p>
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-500 text-sm mb-6">
            <Clock size={16} className="flex-shrink-0" />
            <span>Self-destructs in 5 minutes. Downloads as ZIP.</span>
          </div>
          <div className="space-y-4">
            <AuthInput label="SET LINK PASSWORD" placeholder="e.g. secret123"
              value={linkPassword} onChange={e => setLinkPassword(e.target.value)} showPasswordToggle error="" />
            <AuthInput label="YOUR VAULT PASSWORD" placeholder="To authorize"
              value={vaultPassword} onChange={e => setVaultPassword(e.target.value)} showPasswordToggle
              error={error} onKeyDown={e => e.key === 'Enter' && handleGenerate()} />
            <div className="flex gap-3">
              <AuthButton variant="secondary" onClick={handleClose}>Cancel</AuthButton>
              <AuthButton variant="amber" onClick={handleGenerate} loading={loading}>Generate Link</AuthButton>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
