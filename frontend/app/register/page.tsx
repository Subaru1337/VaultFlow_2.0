"use client"

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, AlertTriangle } from 'lucide-react'
import { ParticleMesh } from '@/components/particle-mesh'
import { VaultLogo } from '@/components/vault-logo'
import { AuthCard } from '@/components/auth-card'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { PasswordStrength } from '@/components/password-strength'
import { cn } from '@/lib/utils'
import { arrayBufferToHex, deriveKey, generateRandomSalt } from '@/lib/crypto'

type RegisterState = 'form' | 'keygen' | 'mfa'

interface KeyGenStep {
  label: string
  completed: boolean
  active: boolean
}

export default function RegisterPage() {
  const router = useRouter()
  const [state, setState] = useState<RegisterState>('form')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  
  // Key generation steps
  const [keygenSteps, setKeygenSteps] = useState<KeyGenStep[]>([
    { label: 'Generating RSA-2048 key pair...', completed: false, active: false },
    { label: 'Deriving master key with PBKDF2 (390,000 iterations)...', completed: false, active: false },
    { label: 'Encrypting private key with AES-256...', completed: false, active: false },
  ])

  // MFA setup
  const [mfaData, setMfaData] = useState({ secret: '', qrCode: '' })

  const passwordsMatch = password && confirmPassword && password === confirmPassword

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault()
    const newErrors: Record<string, string> = {}

    if (!email) newErrors.email = 'Email is required'
    if (!password) {
      newErrors.password = 'Password is required'
    } else {
      const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,64}$/;
      if (!passwordRegex.test(password)) {
        newErrors.password = 'Password must be 8-64 characters and include at least one uppercase letter, one lowercase letter, one number, and one special character (@$!%*?&).';
      }
    }
    if (!confirmPassword) newErrors.confirmPassword = 'Please confirm your password'
    if (password && confirmPassword && password !== confirmPassword) newErrors.confirmPassword = 'Passwords do not match'

    setErrors(newErrors)
    if (Object.keys(newErrors).length > 0) return

    // Start key generation
    setState('keygen')
    setLoading(true)

    try {
      setKeygenSteps(prev => prev.map((step, idx) => ({ ...step, active: idx === 0, completed: idx < 0 })));
      
      const rsaKeyPair = await window.crypto.subtle.generateKey(
          { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
          true, ["encrypt", "decrypt"]
      );
      const rsaPublicKeyStr = JSON.stringify(await window.crypto.subtle.exportKey("jwk", rsaKeyPair.publicKey));
      const rsaPrivateKeyStr = JSON.stringify(await window.crypto.subtle.exportKey("jwk", rsaKeyPair.privateKey));
      
      setKeygenSteps(prev => prev.map((step, idx) => ({ ...step, active: idx === 1, completed: idx < 1 })));
      
      const saltHex = generateRandomSalt();
      const aesKey = await deriveKey(password, saltHex);
      
      setKeygenSteps(prev => prev.map((step, idx) => ({ ...step, active: idx === 2, completed: idx < 2 })));
      
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const privateKeyBuffer = new TextEncoder().encode(rsaPrivateKeyStr);
      const encryptedPrivateKeyBuffer = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, aesKey, privateKeyBuffer);
      
      const encPrivateKeyPayload = new Uint8Array(iv.length + encryptedPrivateKeyBuffer.byteLength);
      encPrivateKeyPayload.set(iv);
      encPrivateKeyPayload.set(new Uint8Array(encryptedPrivateKeyBuffer), iv.length);
      const rsaPrivateKeyEncHex = arrayBufferToHex(encPrivateKeyPayload.buffer);

      setKeygenSteps(prev => prev.map(step => ({ ...step, active: false, completed: true })));

      const formData = new FormData();
      formData.append('email', email);
      formData.append('password', password);
      formData.append('salt_id', saltHex);
      formData.append('rsa_public_key', rsaPublicKeyStr);
      formData.append('rsa_private_key_enc', rsaPrivateKeyEncHex);

      const response = await fetch('/api/flask/register', { method: 'POST', body: formData });
      const result = await response.json();
      
      if (response.ok && result.success) {
          setMfaData({ secret: result.secret, qrCode: result.qr_code });
          setState('mfa')
      } else {
          setErrors({ submit: result.message || 'Registration failed.' });
          setState('form')
      }
    } catch (err: any) {
        setErrors({ submit: err.message || 'Error generating encryption keys.' });
        setState('form')
    } finally {
        setLoading(false);
    }
  }

  const handleMFAComplete = () => {
    router.push('/login')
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

          {state === 'form' && (
            <>
              {/* Heading */}
              <h1 className="text-3xl font-light text-center mb-2">
                Create Your Vault
              </h1>
              <p className="text-primary font-mono text-xs text-center mb-8">
                Your keys are generated here. We never see them.
              </p>

              {errors.submit && (
                <div className="mb-4 p-3 rounded-md bg-red-500/10 border border-red-500/20 text-red-500 text-sm text-center">
                  {errors.submit}
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleRegister} className="space-y-5">
                <AuthInput
                  label="EMAIL"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  error={errors.email}
                  autoComplete="email"
                />

                <div className="space-y-2">
                  <AuthInput
                    label="PASSWORD"
                    placeholder="Create a strong password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    showPasswordToggle
                    error={errors.password}
                    autoComplete="new-password"
                  />
                  <PasswordStrength password={password} />
                </div>

                <div className="relative">
                  <AuthInput
                    label="CONFIRM PASSWORD"
                    placeholder="Confirm your password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    showPasswordToggle
                    error={errors.confirmPassword}
                    autoComplete="new-password"
                  />
                  {passwordsMatch && (
                    <div className="absolute right-3 top-9 text-emerald-500">
                      <Check size={18} />
                    </div>
                  )}
                </div>

                <AuthButton type="submit" variant="violet" loading={loading}>
                  Generate Keys & Create Vault
                </AuthButton>
              </form>

              {/* Footer */}
              <p className="text-center mt-6 text-sm text-muted-foreground">
                Already have a vault?{' '}
                <Link 
                  href="/login" 
                  className="text-primary hover:underline transition-colors"
                >
                  Sign In
                </Link>
              </p>
            </>
          )}

          {state === 'keygen' && (
            <div className="animate-in fade-in duration-300">
              <h1 className="text-2xl font-light text-center mb-2">
                Generating encryption keys...
              </h1>
              <p className="text-muted-foreground font-mono text-sm text-center mb-8">
                This happens in your browser. We cannot see your keys.
              </p>

              <div className="space-y-4">
                {keygenSteps.map((step, index) => (
                  <div 
                    key={index}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-lg transition-all duration-300",
                      step.active && "bg-white/5"
                    )}
                  >
                    <div className={cn(
                      "w-6 h-6 rounded-full flex items-center justify-center transition-all duration-300",
                      step.completed 
                        ? "bg-emerald-500" 
                        : step.active 
                          ? "border-2 border-primary animate-spin border-t-transparent" 
                          : "border-2 border-white/20"
                    )}>
                      {step.completed && <Check size={14} className="text-white" />}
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

          {state === 'mfa' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h1 className="text-2xl font-light text-center mb-2">
                Secure Your Vault
              </h1>
              <p className="text-muted-foreground font-mono text-sm text-center mb-6">
                Scan this QR code with your authenticator app
              </p>

              {/* QR Code */}
              <div className="flex justify-center mb-6">
                <div className="w-48 h-48 bg-white rounded-lg p-4 flex items-center justify-center">
                  {mfaData.qrCode ? (
                    <img src={`data:image/png;base64,${mfaData.qrCode}`} alt="MFA QR Code" className="w-full h-full object-contain" />
                  ) : (
                    <div className="w-full h-full animate-pulse bg-gray-200 rounded" />
                  )}
                </div>
              </div>

              {/* Secret key */}
              <div className="text-center mb-6">
                <p className="text-xs text-muted-foreground mb-2">Or enter this code manually:</p>
                <p className="font-mono text-sm text-muted-foreground bg-white/5 px-4 py-2 rounded inline-block">
                  {mfaData.secret}
                </p>
              </div>

              {/* Warning */}
              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 mb-6">
                <AlertTriangle size={18} className="text-amber-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-amber-500">
                  This code cannot be recovered. Save it somewhere safe now.
                </p>
              </div>

              <AuthButton onClick={handleMFAComplete}>
                {"I've saved this code → Go to Login"}
              </AuthButton>
            </div>
          )}
        </AuthCard>
      </div>
    </main>
  )
}

