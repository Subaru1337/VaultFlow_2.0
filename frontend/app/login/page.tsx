"use client"

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ParticleMesh } from '@/components/particle-mesh'
import { VaultLogo } from '@/components/vault-logo'
import { AuthCard } from '@/components/auth-card'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { OTPInput } from '@/components/otp-input'
import { prefetchDashboardData } from '@/lib/api'

type LoginState = 'credentials' | 'mfa'

export default function LoginPage() {
  const router = useRouter()
  const [state, setState] = useState<LoginState>('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [otpError, setOtpError] = useState(false)
  const [rateLimited, setRateLimited] = useState(false)

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    if (email && password) {
      const formData = new FormData()
      formData.append('email', email)
      formData.append('password', password)

      try {
        const response = await fetch('/api/flask/login', { method: 'POST', body: formData })
        
        if (response.status === 429) {
          setError('Too many failed attempts. Please try again later.')
          setLoading(false)
          return
        }
        
        const result = await response.json()

        if (response.ok && result.success) {
          if (result.require_mfa) {
            setState('mfa')
          } else {
            sessionStorage.setItem('accessToken', result.access_token)
            sessionStorage.setItem('userSalt', result.salt)
            sessionStorage.setItem('userEmail', email)
            sessionStorage.setItem('rsaPrivateKeyEnc', result.rsa_private_key_enc)
            sessionStorage.setItem('rsaPublicKey', result.rsa_public_key)
            // Start prefetch before redirect — dashboard will consume the cached promise
            prefetchDashboardData(result.access_token)
            router.push('/dashboard')
          }
        } else {
          setError(result.message || 'Login failed.')
        }
      } catch (err: any) {
        setError(err.message || 'An error occurred.')
      }
    } else {
      setError('Please enter your email and password')
    }
    setLoading(false)
  }

  const handleOTPComplete = async (otp: string) => {
    setOtpError(false)
    setLoading(true)

    if (otp.length === 6) {
      const formData = new FormData()
      formData.append('mfa_code', otp)
      try {
        const response = await fetch('/api/flask/verify_mfa', { method: 'POST', body: formData })
        
        if (response.status === 429) {
          setRateLimited(true)
          setOtpError(false)
          setLoading(false)
          return
        }
        
        const result = await response.json()
        
        if (response.ok && result.success) {
            sessionStorage.setItem('accessToken', result.access_token)
            sessionStorage.setItem('userSalt', result.salt)
            sessionStorage.setItem('userEmail', email)
            sessionStorage.setItem('rsaPrivateKeyEnc', result.rsa_private_key_enc)
            sessionStorage.setItem('rsaPublicKey', result.rsa_public_key)
            // Start prefetch before redirect — dashboard will consume the cached promise
            prefetchDashboardData(result.access_token)
            router.push('/dashboard')
        } else {
            setOtpError(true)
        }
      } catch {
        setOtpError(true)
      }
    } else {
      setOtpError(true)
    }
    setLoading(false)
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

          {state === 'credentials' ? (
            <>
              {/* Heading */}
              <h1 className="text-3xl font-light text-center mb-2">
                Access Your Vault
              </h1>
              <p className="text-muted-foreground font-mono text-sm text-center mb-8">
                Zero-knowledge. Client-side encryption.
              </p>

              {/* Form */}
              <form onSubmit={handleLogin} className="space-y-5">
                <AuthInput
                  label="EMAIL"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  error={error && !email ? 'Email is required' : ''}
                  autoComplete="email"
                />

                <AuthInput
                  label="PASSWORD"
                  placeholder="Enter your password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  showPasswordToggle
                  error={error && !password ? 'Password is required' : error}
                  autoComplete="current-password"
                />

                <AuthButton type="submit" loading={loading}>
                  Sign In
                </AuthButton>
              </form>

              {/* Footer */}
              <p className="text-center mt-6 text-sm text-muted-foreground">
                {"Don't have an account? "}
                <Link 
                  href="/register" 
                  className="text-primary hover:underline transition-colors"
                >
                  Create Vault
                </Link>
              </p>
            </>
          ) : (
            <>
              {/* MFA State */}
              <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                <h1 className="text-2xl font-light text-center mb-2">
                  Enter authenticator code
                </h1>
                <p className="text-muted-foreground font-mono text-sm text-center mb-8">
                  Check your authenticator app for a 6-digit code
                </p>

                <div className="space-y-6">
                  <OTPInput 
                    onComplete={handleOTPComplete} 
                    error={otpError}
                  />

                  {otpError && (
                    <p className="text-center text-sm text-destructive animate-in fade-in duration-200">
                      Invalid code. Please try again.
                    </p>
                  )}
                  {rateLimited && (
                    <p className="text-center text-sm text-orange-400 animate-in fade-in duration-200">
                      Too many failed attempts. Please try again later.
                    </p>
                  )}

                  {loading && (
                    <p className="text-center text-sm text-muted-foreground">
                      Verifying...
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => setState('credentials')}
                    className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Back to login
                  </button>
                </div>
              </div>
            </>
          )}
        </AuthCard>
      </div>
    </main>
  )
}
