"use client"

import { useState } from 'react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'

interface CreateFolderModalProps {
  isOpen: boolean
  onClose: () => void
  onCreate: (name: string) => void
}

export function CreateFolderModal({ isOpen, onClose, onCreate }: CreateFolderModalProps) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const handleCreate = () => {
    if (!name.trim()) {
      setError('Folder name is required')
      return
    }
    onCreate(name.trim())
    setName('')
    setError('')
  }

  const handleClose = () => {
    setName('')
    setError('')
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose}>
      <h2 className="text-xl font-semibold mb-4">Create New Folder</h2>
      <div className="space-y-4">
        <AuthInput
          label="FOLDER NAME"
          placeholder="e.g. Project Alpha"
          value={name}
          onChange={e => setName(e.target.value)}
          error={error}
          onKeyDown={e => e.key === 'Enter' && handleCreate()}
        />
        <div className="flex gap-3">
          <AuthButton variant="secondary" onClick={handleClose}>
            Cancel
          </AuthButton>
          <AuthButton onClick={handleCreate}>
            Create Folder
          </AuthButton>
        </div>
      </div>
    </Modal>
  )
}
