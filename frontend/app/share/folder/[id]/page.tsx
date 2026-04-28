"use client"

import { useState, use } from 'react'
import { Shield, AlertTriangle, Check, Loader2, FolderOpen } from 'lucide-react'
import { ParticleMesh } from '@/components/particle-mesh'
import { VaultLogo } from '@/components/vault-logo'
import { AuthCard } from '@/components/auth-card'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { cn } from '@/lib/utils'

type PageState = 'input' | 'decrypting' | 'success' | 'error'

export default function FolderSharePage({ params }: { params: Promise<{ id: string }> }) {
  const unwrappedParams = use(params)
  const shareId = unwrappedParams.id

  const [state, setState] = useState<PageState>('input')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [folderName, setFolderName] = useState('')
  const [progress, setProgress] = useState('')

  const handleDecrypt = async () => {
    if (!password) {
      setError('Password is required')
      return
    }

    setError('')
    setState('decrypting')

    try {
      // Step 1: Fetch folder share metadata
      setProgress('Fetching folder data...')
      const metaResp = await fetch(`/api/flask/api/folder-share/${shareId}`)
      if (!metaResp.ok) {
        const err = await metaResp.json()
        throw new Error(err.message || 'This folder link has expired or been used.')
      }
      const meta = await metaResp.json()
      setFolderName(meta.folder_name)
      const files = meta.files

      if (files.length === 0) throw new Error('No files in this folder.')

      // Step 2: Import crypto helpers
      const { hexToArrayBuffer } = await import('@/lib/crypto')
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()

      const encoder = new TextEncoder()
      const passwordKey = await window.crypto.subtle.importKey('raw', encoder.encode(password), { name: 'PBKDF2' }, false, ['deriveKey'])

      // Step 3: Process each file
      let completed = 0;
      const filePromises = files.map(async (file: any, i: number) => {
        try {
          // 3a: Decrypt AES key with link password
          const [ivHex, saltHex] = file.salt_id.split(':')
          const encAesKeyBuffer = hexToArrayBuffer(file.encrypted_aes_key)
          const saltBuffer = hexToArrayBuffer(saltHex)
          const linkIvBuffer = hexToArrayBuffer(ivHex)

          const linkAesKey = await window.crypto.subtle.deriveKey(
            { name: 'PBKDF2', salt: saltBuffer, iterations: 100000, hash: 'SHA-256' },
            passwordKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
          )

          let rawAesKey
          try {
            rawAesKey = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: linkIvBuffer }, linkAesKey, encAesKeyBuffer)
          } catch {
            throw new Error('Decryption failed. Incorrect password.')
          }

          // 3b: Download encrypted file blob
          const fileResp = await fetch(`/api/flask/api/folder-share/file/${file.file_id}`)
          if (!fileResp.ok) return null
          const encryptedBuffer = await fileResp.arrayBuffer()

          // 3c: Decrypt file
          const aesKey = await window.crypto.subtle.importKey('raw', rawAesKey, { name: 'AES-GCM' }, false, ['decrypt'])
          const fileIv = encryptedBuffer.slice(0, 12)
          const fileData = encryptedBuffer.slice(12)
          const decryptedBuffer = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fileIv }, aesKey, fileData)

          let finalBuffer: ArrayBuffer = decryptedBuffer;
          let finalFilename = file.filename;
          if (finalFilename.endsWith('.gz')) {
            try {
              finalBuffer = await new Response(
                new Blob([decryptedBuffer]).stream().pipeThrough(new (window as any).DecompressionStream('gzip'))
              ).arrayBuffer();
              finalFilename = finalFilename.slice(0, -3); // strip .gz
            } catch {
              finalBuffer = decryptedBuffer;
            }
          }

          completed++;
          setProgress(`Decrypted ${completed} of ${files.length} files...`);

          return { filename: finalFilename, decryptedBuffer: finalBuffer }
        } catch (err: any) {
          console.error(`Failed to decrypt file ${file.filename}`, err)
          if (err.message.includes('Incorrect password')) throw err;
          return null
        }
      })

      const decryptedFiles = await Promise.all(filePromises)
      
      for (const res of decryptedFiles) {
        if (res) zip.file(res.filename, res.decryptedBuffer)
      }

      // Step 4: Generate ZIP and download
      setProgress('Creating ZIP archive...')
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(zipBlob)
      link.download = `${meta.folder_name}.zip`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(link.href)

      setState('success')
    } catch (e: any) {
      setErrorMessage(e.message || 'An unknown error occurred.')
      setState('error')
    }
  }

  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <ParticleMesh />
      <div className="relative z-10 w-full max-w-md">
        <AuthCard>
          <div className="flex justify-center mb-8">
            <VaultLogo size="lg" />
          </div>

          {state === 'input' && (
            <>
              <div className="flex items-center justify-center gap-3 mb-2">
                <FolderOpen className="text-amber-500" size={24} />
                <h1 className="text-2xl font-light">Secure Folder Ready</h1>
              </div>
              <p className="text-muted-foreground text-sm text-center mb-6">
                This folder link is encrypted and self-destructs after access. Enter the password set by the sender.
              </p>

              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 mb-6">
                <AlertTriangle size={18} className="text-amber-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-amber-500">
                  This link will be permanently destroyed after you download the folder.
                </p>
              </div>

              <div className="space-y-4">
                <AuthInput
                  label="ENTER LINK PASSWORD"
                  placeholder="Password from sender"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  showPasswordToggle
                  error={error}
                  onKeyDown={e => e.key === 'Enter' && handleDecrypt()}
                />
                <AuthButton onClick={handleDecrypt}>
                  Decrypt & Download ZIP
                </AuthButton>
              </div>
            </>
          )}

          {state === 'decrypting' && (
            <div className="animate-in fade-in duration-300 text-center">
              <Loader2 className="mx-auto h-10 w-10 text-primary animate-spin mb-6" />
              <h1 className="text-xl font-light mb-2">Decrypting folder...</h1>
              <p className="text-sm text-muted-foreground font-mono">{progress}</p>
            </div>
          )}

          {state === 'success' && (
            <div className="text-center animate-in fade-in zoom-in duration-500">
              <div className="relative w-24 h-24 mx-auto mb-6">
                <svg className="w-full h-full" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(16, 185, 129, 0.2)" strokeWidth="6" />
                  <circle cx="50" cy="50" r="45" fill="none" stroke="#10B981" strokeWidth="6"
                    strokeLinecap="round" strokeDasharray="283" strokeDashoffset="0"
                    className="animate-[draw-circle_0.6s_ease-out_forwards]"
                    style={{ transformOrigin: 'center', transform: 'rotate(-90deg)' }} />
                  <path d="M30 50 L45 65 L70 35" fill="none" stroke="#10B981" strokeWidth="6"
                    strokeLinecap="round" strokeLinejoin="round" strokeDasharray="60" strokeDashoffset="60"
                    className="animate-[draw-check_0.4s_ease-out_0.4s_forwards]" />
                </svg>
              </div>
              <h1 className="text-2xl font-light mb-2 text-emerald-500">ZIP Downloaded!</h1>
              <p className="text-muted-foreground text-sm">
                Folder &apos;{folderName}&apos; has been decrypted. This link is now destroyed.
              </p>
            </div>
          )}

          {state === 'error' && (
            <div className="text-center animate-in fade-in duration-300">
              <div className="w-20 h-20 rounded-full bg-destructive/20 flex items-center justify-center mx-auto mb-6">
                <AlertTriangle size={36} className="text-destructive" />
              </div>
              <h1 className="text-xl font-light mb-2 text-destructive">{errorMessage}</h1>
              {errorMessage.includes('Incorrect') && (
                <AuthButton className="mt-6" onClick={() => { setState('input'); setPassword('') }}>
                  Try Again
                </AuthButton>
              )}
            </div>
          )}
        </AuthCard>
      </div>

      <style jsx>{`
        @keyframes draw-circle { from { stroke-dashoffset: 283; } to { stroke-dashoffset: 0; } }
        @keyframes draw-check { to { stroke-dashoffset: 0; } }
      `}</style>
    </main>
  )
}
