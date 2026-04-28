"use client"

import { useState, useEffect } from 'react'
import { Folder } from 'lucide-react'
import { Modal } from '@/components/modal'
import { AuthInput } from '@/components/auth-input'
import { AuthButton } from '@/components/auth-button'
import { authFetch } from '@/lib/api'

interface FolderItem {
  id: number
  name: string
}

interface BulkMoveModalProps {
  isOpen: boolean
  onClose: () => void
  selectedFileIds: Set<string>
  onMoved: (added: number, skipped: number) => void
}

export function BulkMoveModal({ isOpen, onClose, selectedFileIds, onMoved }: BulkMoveModalProps) {
  const [folders, setFolders] = useState<FolderItem[]>([])
  const [newFolderName, setNewFolderName] = useState('')
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (isOpen) {
      fetchFolders()
      setNewFolderName('')
      setSelectedFolderId(null)
      setError('')
    }
  }, [isOpen])

  const fetchFolders = async () => {
    try {
      const resp = await authFetch('/api/flask/api/folders')
      if (resp.ok) {
        const data = await resp.json()
        setFolders(data.filter((f: any) => !f.shared)) // Only owned folders
      }
    } catch (e) {
      console.error(e)
    }
  }

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return null
    try {
      const formData = new FormData()
      formData.append('name', newFolderName)
      const resp = await authFetch('/api/flask/api/folders', { method: 'POST', body: formData })
      if (resp.ok) {
        const data = await resp.json()
        return data.folder_id
      }
    } catch (e) {
      console.error(e)
    }
    return null
  }

  const handleMove = async () => {
    setError('')
    setLoading(true)

    try {
      let targetFolderId = selectedFolderId

      if (!targetFolderId && newFolderName.trim()) {
        targetFolderId = await handleCreateFolder()
      }

      if (!targetFolderId) {
        setError('Please select or create a folder')
        setLoading(false)
        return
      }

      const fileIds = Array.from(selectedFileIds)
      const resp = await authFetch(`/api/flask/api/folders/${targetFolderId}/files/bulk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fileIds }),
      })

      const data = await resp.json()
      if (resp.ok) {
        onMoved(data.added || 0, data.skipped || 0)
        onClose()
      } else {
        setError(data.message || 'Failed to move files')
      }
    } catch (e) {
      setError('An error occurred moving files')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <h2 className="text-xl font-semibold mb-2">Move to Folder</h2>
      <p className="text-sm text-muted-foreground mb-6">
        Move {selectedFileIds.size} selected file(s) into a folder.
      </p>

      <div className="space-y-4">
        <AuthInput
          label="CREATE NEW FOLDER (OPTIONAL)"
          type="text"
          placeholder="New Folder Name"
          value={newFolderName}
          onChange={e => {
            setNewFolderName(e.target.value)
            if (e.target.value) setSelectedFolderId(null)
          }}
        />

        {folders.length > 0 && (
          <div>
            <label className="text-xs font-semibold tracking-wider text-muted-foreground mb-2 block">
              OR SELECT EXISTING
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-2">
              {folders.map(f => (
                <button
                  key={f.id}
                  onClick={() => {
                    setSelectedFolderId(f.id)
                    setNewFolderName('')
                  }}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                    selectedFolderId === f.id
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-white/5 bg-[#0D1117] hover:border-white/20 text-muted-foreground hover:text-white'
                  }`}
                >
                  <Folder size={18} className={selectedFolderId === f.id ? 'text-primary' : 'text-muted-foreground'} />
                  <span className="truncate text-sm font-medium">{f.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-3 mt-6">
          <AuthButton variant="secondary" onClick={onClose}>
            Cancel
          </AuthButton>
          <AuthButton variant="violet" onClick={handleMove} loading={loading}>
            Move Files
          </AuthButton>
        </div>
      </div>
    </Modal>
  )
}
