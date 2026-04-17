"use client"

import { useState } from 'react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'

interface PasswordModalProps {
  isOpen: boolean
  onClose: () => void
  onUnlock: (password: string) => Promise<boolean>
  title: string
  description?: string
}

export function PasswordModal({ isOpen, onClose, onUnlock, title, description }: PasswordModalProps) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async () => {
    if (!password) {
      setError('Password is required')
      return
    }

    setLoading(true)
    setError('')

    const success = await onUnlock(password)
    
    if (!success) {
      setError('Incorrect password')
    } else {
      setPassword('')
      onClose()
    }
    setLoading(false)
  }

  const handleClose = () => {
    setPassword('')
    setError('')
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose}>
      <h2 className="text-xl font-semibold mb-2">{title}</h2>
      <p className="text-sm text-muted-foreground mb-6">
        {description || 'Enter your master password to decrypt your private key. It never leaves your browser.'}
      </p>

      <div className="space-y-4">
        <AuthInput
          label="MASTER PASSWORD"
          placeholder="Enter your password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          showPasswordToggle
          error={error}
          onKeyDown={e => e.key === 'Enter' && handleSubmit()}
        />

        <div className="flex gap-3">
          <AuthButton variant="secondary" onClick={handleClose}>
            Cancel
          </AuthButton>
          <AuthButton onClick={handleSubmit} loading={loading}>
            Unlock & Proceed
          </AuthButton>
        </div>
      </div>
    </Modal>
  )
}
