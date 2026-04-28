"use client"

import { useState, useEffect } from 'react'
import { Modal } from '@/components/modal'
import { AuthButton } from '@/components/auth-button'
import { authFetch } from '@/lib/api'
import { Check, File } from 'lucide-react'

interface AddFilesModalProps {
  isOpen: boolean
  onClose: () => void
  folderId: number
  onFilesAdded: () => void
}

interface PickerFile {
  id: string
  name: string
  source: string
  owner: string
  selected: boolean
}

export function AddFilesModal({ isOpen, onClose, folderId, onFilesAdded }: AddFilesModalProps) {
  const [files, setFiles] = useState<PickerFile[]>([])
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const load = async () => {
      setLoading(true)
      try {
        const resp = await authFetch('/api/flask/files')
        if (resp.ok) {
          const data = await resp.json()
          const eligible = data.filter((f: any) => f.source === 'owned' || f.source === 'shared')
          setFiles(eligible.map((f: any) => ({
            id: f.id.toString(),
            name: f.name,
            source: f.source,
            owner: f.source === 'owned' ? 'You' : (f.owner || 'Unknown'),
            selected: false
          })))
        }
      } catch (e) {
        console.error(e)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [isOpen])

  const toggleFile = (id: string) => {
    setFiles(prev => prev.map(f => f.id === id ? { ...f, selected: !f.selected } : f))
  }

  const handleSubmit = async () => {
    const selectedIds = files.filter(f => f.selected).map(f => parseInt(f.id))
    if (selectedIds.length === 0) return
    setSubmitting(true)
    try {
      const resp = await authFetch(`/api/flask/api/folders/${folderId}/files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_ids: selectedIds })
      })
      if (resp.ok) {
        onFilesAdded()
        onClose()
      }
    } catch (e) {
      console.error(e)
    } finally {
      setSubmitting(false)
    }
  }

  const selectedCount = files.filter(f => f.selected).length

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <h2 className="text-xl font-semibold mb-4">Add Files to Folder</h2>
      
      {loading ? (
        <div className="animate-pulse space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-12 bg-white/5 rounded-lg w-full" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No files available to add.</p>
      ) : (
        <>
          <div className="max-h-64 overflow-y-auto space-y-2 pr-1 mb-4 scrollbar-thin scrollbar-thumb-white/10">
            {files.map((file, index) => (
              <button
                key={`${file.id}-${index}`}
                onClick={() => toggleFile(file.id)}
                className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-all duration-200 text-left ${
                  file.selected 
                    ? 'border-primary/50 bg-primary/10' 
                    : 'border-white/5 bg-[#0D1117] hover:border-white/10'
                }`}
              >
                <div className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 transition-all ${
                  file.selected ? 'bg-primary text-black' : 'border border-white/20'
                }`}>
                  {file.selected && <Check size={12} />}
                </div>
                <File size={16} className="text-muted-foreground flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{file.name}</p>
                  <p className="text-xs text-muted-foreground">{file.owner}</p>
                </div>
                {file.source === 'shared' && (
                  <span className="text-[10px] uppercase font-bold tracking-wider bg-primary/20 text-primary px-2 py-0.5 rounded-full flex-shrink-0">
                    Shared
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {selectedCount} file{selectedCount !== 1 ? 's' : ''} selected
            </span>
            <div className="flex gap-3">
              <AuthButton variant="secondary" onClick={onClose}>Cancel</AuthButton>
              <AuthButton onClick={handleSubmit} loading={submitting} disabled={selectedCount === 0}>
                Add to Folder
              </AuthButton>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
