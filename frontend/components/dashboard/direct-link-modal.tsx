"use client"

import { useState, useEffect } from 'react'
import { Clock, Copy, Check } from 'lucide-react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { getOrUnlockPrivateKey, hexToArrayBuffer, arrayBufferToHex } from '@/lib/crypto'
import { authFetch } from '@/lib/api'

interface DirectLinkModalProps {
  isOpen: boolean
  onClose: () => void
  file: { id: string; name: string } | null
}

export function DirectLinkModal({ isOpen, onClose, file }: DirectLinkModalProps) {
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
      interval = setInterval(() => {
        setTimeRemaining(t => t - 1)
      }, 1000)
    }
    return () => clearInterval(interval)
  }, [generatedLink, timeRemaining])

  const handleGenerate = async () => {
    if (!linkPassword || !vaultPassword || !file) {
      setError('Both link password and your Vault password are required')
      return
    }

    if (linkPassword.length < 5 || linkPassword.length > 10) {
      setError('Link Password must be 5-10 characters long')
      return
    }

    setLoading(true)
    setError('')

    try {
      // 1. Fetch file info
      const fileResp = await authFetch(`/api/flask/download/${file.id}`, { method: 'HEAD' });
      if (!fileResp.ok) throw new Error('Could not fetch file info');
      const userEncryptedAesKeyHex = fileResp.headers.get('X-Encrypted-AES-Key');
      if (!userEncryptedAesKeyHex) throw new Error('Could not get AES key for file');
      
      // 2. Unlock RSA private key
      const userSalt = sessionStorage.getItem('userSalt');
      const rsaPrivateKeyEncHex = sessionStorage.getItem('rsaPrivateKeyEnc');
      if (!userSalt || !rsaPrivateKeyEncHex) throw new Error("Please log in again.");
      
      const rsaPrivKey = await getOrUnlockPrivateKey(vaultPassword, userSalt, rsaPrivateKeyEncHex);
      
      // 3. Decrypt original AES key
      const encAesKeyBuffer = hexToArrayBuffer(userEncryptedAesKeyHex);
      const rawAesKey = await window.crypto.subtle.decrypt({ name: "RSA-OAEP" }, rsaPrivKey, encAesKeyBuffer);
      
      // 4. Derive symmetric key from linkPassword
      const encoder = new TextEncoder();
      const passwordKey = await window.crypto.subtle.importKey("raw", encoder.encode(linkPassword), {name: "PBKDF2"}, false, ["deriveKey"]);
      const linkSalt = window.crypto.getRandomValues(new Uint8Array(16));
      const linkAesKey = await window.crypto.subtle.deriveKey(
        { "name": "PBKDF2", salt: linkSalt, "iterations": 100000, "hash": "SHA-256" },
        passwordKey, { "name": "AES-GCM", "length": 256 }, false, [ "encrypt" ]
      );

      // 5. Encrypt rawAesKey with linkAesKey
      const linkIv = window.crypto.getRandomValues(new Uint8Array(12));
      const linkEncryptedRawAesKeyBuffer = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv: linkIv }, linkAesKey, rawAesKey);
      
      // 6. Complete payload
      const payloadIv = arrayBufferToHex(linkIv);
      const payloadSalt = arrayBufferToHex(linkSalt);
      const payloadKey = arrayBufferToHex(linkEncryptedRawAesKeyBuffer);

      const formData = new FormData();
      formData.append('file_id', file.id);
      formData.append('salt_id', `${payloadIv}:${payloadSalt}`);
      formData.append('encrypted_aes_key', payloadKey);
      formData.append('link_password', linkPassword); // For backend validation

      const genResp = await authFetch('/api/flask/api/direct-share', { method: 'POST', body: formData });
      const genResult = await genResp.json();

      if (!genResp.ok) throw new Error(genResult.message || 'Failed to generate link');

      setGeneratedLink(window.location.origin + `/share/${genResult.link_id}`)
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

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose}>
      {generatedLink ? (
        <div className="animate-in fade-in duration-300">
          <h2 className="text-xl font-semibold mb-2">Link Generated</h2>
          
          <div className="flex items-center gap-2 text-amber-500 text-sm mb-4">
            <Clock size={16} />
            <span className="font-mono">Expires in {formatTime(timeRemaining)}</span>
          </div>

          <div className="space-y-4">
            <div className="relative">
              <input
                type="text"
                value={generatedLink}
                readOnly
                className="w-full px-4 py-3 pr-12 rounded-lg font-mono text-sm bg-[#0D1117] border border-white/10"
              />
            </div>

            <AuthButton variant="amber" onClick={handleCopy}>
              {copied ? (
                <span className="flex items-center gap-2">
                  <Check size={16} /> Copied!
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Copy size={16} /> Copy Link
                </span>
              )}
            </AuthButton>

            <p className="text-xs text-muted-foreground text-center">
              This link will self-destruct after first access or when the timer expires.
            </p>
          </div>
        </div>
      ) : (
        <>
          <h2 className="text-xl font-semibold mb-2">Create Destructible Link</h2>
          <p className="text-sm text-muted-foreground mb-2">
            File: <span className="text-foreground font-mono">{file?.name}</span>
          </p>

          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-500 text-sm mb-6">
            <Clock size={16} className="flex-shrink-0" />
            <span>Self-destructs in 5 minutes after creation or first access</span>
          </div>

          <div className="space-y-4">
            <AuthInput
              label="SET A PASSWORD FOR THIS LINK"
              placeholder="e.g. secret123"
              value={linkPassword}
              onChange={e => setLinkPassword(e.target.value)}
              showPasswordToggle
              error={error && !vaultPassword ? error : ''}
            />

            <AuthInput
              label="YOUR VAULT PASSWORD"
              placeholder="To authorize link generation"
              type="password"
              value={vaultPassword}
              onChange={e => setVaultPassword(e.target.value)}
              showPasswordToggle
              error={error && vaultPassword ? error : ''}
              onKeyDown={e => e.key === 'Enter' && handleGenerate()}
            />

            <div className="flex gap-3">
              <AuthButton variant="secondary" onClick={handleClose}>
                Cancel
              </AuthButton>
              <AuthButton variant="amber" onClick={handleGenerate} loading={loading}>
                Generate Link
              </AuthButton>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
