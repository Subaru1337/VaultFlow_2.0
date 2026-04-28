"use client"

import { useState, use } from 'react'
import { Shield, AlertTriangle, Check, Loader2 } from 'lucide-react'
import { ParticleMesh } from '@/components/particle-mesh'
import { VaultLogo } from '@/components/vault-logo'
import { AuthCard } from '@/components/auth-card'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { cn } from '@/lib/utils'

type PageState = 'input' | 'decrypting' | 'success' | 'error'

interface DecryptStep {
  label: string
  completed: boolean
  active: boolean
}

export default function ShareLinkPage({ params }: { params: Promise<{ id: string }> }) {
  const unwrappedParams = use(params);
  const id = unwrappedParams.id;
  const [state, setState] = useState<PageState>('input')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  
  const [decryptSteps, setDecryptSteps] = useState<DecryptStep[]>([
    { label: 'Fetching encrypted data...', completed: false, active: false },
    { label: 'Decrypting AES key...', completed: false, active: false },
    { label: 'Decrypting file...', completed: false, active: false },
    { label: 'Preparing download...', completed: false, active: false },
  ])

  const setStepActive = (stepIdx: number) => {
    setDecryptSteps(prev => prev.map((step, idx) => ({
      ...step,
      active: idx === stepIdx,
      completed: idx < stepIdx,
    })))
  }

  const handleDecrypt = async () => {
    if (!password) {
      setError('Password is required')
      return
    }

    setError('')
    setState('decrypting')

    try {
      // Step 0: Fetching encrypted data
      setStepActive(0);
      const response = await fetch(`/api/flask/api/share/${id}`);
      if (response.status === 404 || response.status === 410 || !response.ok) {
        throw new Error('This link has expired or been used.');
      }

      const encAesKeyHex = response.headers.get('X-Share-Encrypted-AES-Key');
      const shareSaltId = response.headers.get('X-Share-Salt-Id');
      let filename = 'downloaded-file.bin';
      const disposition = response.headers.get('Content-Disposition');
      if (disposition && disposition.includes('filename=')) {
          filename = disposition.split('filename=')[1].replace(/"/g, '');
          if (filename.endsWith('.enc')) {
              filename = filename.slice(0, -4);
          }
      }

      if (!encAesKeyHex || !shareSaltId) {
        throw new Error("Missing cryptographic materials from server.");
      }

      const [ivHex, saltHex] = shareSaltId.split(':');
      if (!ivHex || !saltHex) {
        throw new Error("Invalid cryptographic salt ID format.");
      }

      const encryptedBuffer = await response.arrayBuffer();

      // Step 1: Decrypting AES key
      setStepActive(1);
      const { hexToArrayBuffer } = await import('@/lib/crypto');
      const encAesKeyBuffer = hexToArrayBuffer(encAesKeyHex);
      const saltBuffer = hexToArrayBuffer(saltHex);
      const linkIvBuffer = hexToArrayBuffer(ivHex);

      const encoder = new TextEncoder();
      const passwordKey = await window.crypto.subtle.importKey("raw", encoder.encode(password), {name: "PBKDF2"}, false, ["deriveKey"]);
      const linkAesKey = await window.crypto.subtle.deriveKey(
        { "name": "PBKDF2", salt: saltBuffer, "iterations": 100000, "hash": "SHA-256" },
        passwordKey, { "name": "AES-GCM", "length": 256 }, false, [ "decrypt" ]
      );

      let rawAesKey;
      try {
        rawAesKey = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv: linkIvBuffer }, linkAesKey, encAesKeyBuffer);
      } catch (err) {
        throw new Error('Decryption failed. Incorrect password.');
      }

      // Step 2: Decrypting file
      setStepActive(2);
      const aesKey = await window.crypto.subtle.importKey("raw", rawAesKey, { name: 'AES-GCM' }, false, ['decrypt']);
      const fileIv = encryptedBuffer.slice(0, 12);
      const data = encryptedBuffer.slice(12);

      let decryptedBuffer;
      try {
        decryptedBuffer = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fileIv }, aesKey, data);
      } catch (err) {
          throw new Error('File decryption failed.');
      }

      // Decompress if the file was stored with .gz compression flag
      let finalBuffer: ArrayBuffer = decryptedBuffer;
      if (filename.endsWith('.gz')) {
        try {
          finalBuffer = await new Response(
            new Blob([decryptedBuffer]).stream().pipeThrough(new (window as any).DecompressionStream('gzip'))
          ).arrayBuffer();
          filename = filename.slice(0, -3); // strip .gz
        } catch {
          finalBuffer = decryptedBuffer;
        }
      }

      // Step 3: Preparing download
      setStepActive(3);
      const blob = new Blob([finalBuffer], {type: 'application/octet-stream'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);

      // Finish
      setDecryptSteps(prev => prev.map(step => ({ ...step, completed: true, active: false })))
      await new Promise(resolve => setTimeout(resolve, 300))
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
          {/* Logo */}
          <div className="flex justify-center mb-8">
            <VaultLogo size="lg" />
          </div>

          {state === 'input' && (
            <>
              {/* Heading */}
              <div className="flex items-center justify-center gap-3 mb-2">
                <Shield className="text-primary" size={24} />
                <h1 className="text-2xl font-light">Secure File Ready</h1>
              </div>
              <p className="text-muted-foreground text-sm text-center mb-6">
                This link is encrypted and self-destructs after access. Enter the password set by the sender.
              </p>

              {/* Warning */}
              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 mb-6">
                <AlertTriangle size={18} className="text-amber-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-amber-500">
                  This link will be permanently destroyed after you download the file.
                </p>
              </div>

              {/* Form */}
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
                  Decrypt & Download
                </AuthButton>
              </div>
            </>
          )}

          {state === 'decrypting' && (
            <div className="animate-in fade-in duration-300">
              <h1 className="text-xl font-light text-center mb-6">
                Decrypting file...
              </h1>

              <div className="space-y-3">
                {decryptSteps.map((step, index) => (
                  <div 
                    key={index}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-lg transition-all duration-300",
                      step.active && "bg-white/5"
                    )}
                  >
                    <div className={cn(
                      "w-5 h-5 rounded-full flex items-center justify-center transition-all duration-300",
                      step.completed 
                        ? "bg-emerald-500" 
                        : step.active 
                          ? "border-2 border-primary" 
                          : "border-2 border-white/20"
                    )}>
                      {step.completed && <Check size={12} className="text-white" />}
                      {step.active && <Loader2 size={12} className="text-primary animate-spin" />}
                    </div>
                    <span className={cn(
                      "font-mono text-sm transition-colors duration-300",
                      step.completed 
                        ? "text-emerald-500" 
                        : step.active 
                          ? "text-foreground" 
                          : "text-muted-foreground"
                    )}>
                      {step.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {state === 'success' && (
            <div className="text-center animate-in fade-in zoom-in duration-500">
              {/* Animated checkmark */}
              <div className="relative w-24 h-24 mx-auto mb-6">
                <svg 
                  className="w-full h-full" 
                  viewBox="0 0 100 100"
                >
                  <circle 
                    cx="50" 
                    cy="50" 
                    r="45" 
                    fill="none" 
                    stroke="rgba(16, 185, 129, 0.2)" 
                    strokeWidth="6"
                  />
                  <circle 
                    cx="50" 
                    cy="50" 
                    r="45" 
                    fill="none" 
                    stroke="#10B981" 
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray="283"
                    strokeDashoffset="0"
                    className="animate-[draw-circle_0.6s_ease-out_forwards]"
                    style={{ 
                      transformOrigin: 'center',
                      transform: 'rotate(-90deg)',
                    }}
                  />
                  <path
                    d="M30 50 L45 65 L70 35"
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="60"
                    strokeDashoffset="60"
                    className="animate-[draw-check_0.4s_ease-out_0.4s_forwards]"
                  />
                </svg>
              </div>

              <h1 className="text-2xl font-light mb-2 text-emerald-500">
                Download started!
              </h1>
              <p className="text-muted-foreground text-sm">
                This link has been permanently destroyed.
              </p>
            </div>
          )}

          {state === 'error' && (
            <div className="text-center animate-in fade-in duration-300">
              <div className="w-20 h-20 rounded-full bg-destructive/20 flex items-center justify-center mx-auto mb-6">
                <AlertTriangle size={36} className="text-destructive" />
              </div>

              <h1 className="text-xl font-light mb-2 text-destructive">
                {errorMessage}
              </h1>
              
              {errorMessage.includes('Incorrect') && (
                <AuthButton 
                  className="mt-6" 
                  onClick={() => {
                    setState('input')
                    setPassword('')
                    setDecryptSteps(prev => prev.map(s => ({ ...s, completed: false, active: false })))
                  }}
                >
                  Try Again
                </AuthButton>
              )}
            </div>
          )}
        </AuthCard>
      </div>

      {/* Custom animation styles */}
      <style jsx>{`
        @keyframes draw-circle {
          from { stroke-dashoffset: 283; }
          to { stroke-dashoffset: 0; }
        }
        @keyframes draw-check {
          to { stroke-dashoffset: 0; }
        }
      `}</style>
    </main>
  )
}
