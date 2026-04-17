"use client"

import { useState } from 'react'
import { 
  Download, 
  UserPlus, 
  Link2, 
  Trash2, 
  FileText, 
  Image, 
  FileSpreadsheet,
  File,
  Lock
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface FileItem {
  id: string
  name: string
  owner: string
  type: string
  uploadedAt: string
  source: string
}

interface FileListProps {
  files: FileItem[]
  activeTab?: string
  onDownload: (file: FileItem) => void
  onShare: (file: FileItem) => void
  onDirectLink: (file: FileItem) => void
  onDelete: (file: FileItem) => void
}

const getFileIcon = (type: string) => {
  switch (type.toLowerCase()) {
    case 'pdf':
      return <FileText className="text-red-400" />
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
      return <Image className="text-purple-400" />
    case 'xlsx':
    case 'csv':
      return <FileSpreadsheet className="text-green-400" />
    default:
      return <File className="text-blue-400" />
  }
}

export function FileList({ files, activeTab, onDownload, onShare, onDirectLink, onDelete }: FileListProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const handleDeleteClick = (file: FileItem) => {
    setDeletingId(file.id)
  }

  const confirmDelete = (file: FileItem) => {
    onDelete(file)
    setDeletingId(null)
  }

  if (files.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mb-4">
          <Lock size={32} className="text-muted-foreground" />
        </div>
        <h3 className="text-lg font-medium mb-2">Your vault is empty</h3>
        <p className="text-muted-foreground text-sm">Encrypted files will appear here</p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          Your Encrypted Files
          <span className="text-xs bg-white/10 px-2 py-0.5 rounded-full text-muted-foreground">
            {files.length}
          </span>
        </h2>
      </div>

      {files.map((file, index) => (
        <div
          key={`${file.source}-${file.id}-${index}`}
          className="glass rounded-lg p-4 flex items-center gap-4 group hover:border-primary/30 transition-all duration-200"
        >
          {/* File icon */}
          <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center">
            {getFileIcon(file.type)}
          </div>

          {/* File info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="font-medium truncate">{file.name}</p>
              {file.source === 'shared' && (
                <span className="text-[10px] uppercase font-bold tracking-wider bg-primary/20 text-primary px-2 py-0.5 rounded-full">
                  Shared
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {file.source === 'shared_by_me' ? `Shared with: ${file.owner}` : file.owner}
            </p>
          </div>

          {/* Upload date */}
          <p className="text-sm text-muted-foreground font-mono hidden sm:block">
            {file.uploadedAt}
          </p>

          {/* Actions */}
          {file.source === 'shared_by_me' ? (
            <div className="flex items-center text-xs text-muted-foreground bg-white/5 px-2 py-1 rounded-md opacity-0 group-hover:opacity-100 transition-opacity">
              Audit Record
            </div>
          ) : deletingId === file.id ? (
            <div className="flex items-center gap-2 animate-in fade-in duration-200">
              <span className="text-sm text-muted-foreground">Are you sure?</span>
              <button
                onClick={() => confirmDelete(file)}
                className="px-3 py-1 text-sm bg-destructive/20 text-destructive rounded hover:bg-destructive/30 transition-colors"
              >
                Confirm
              </button>
              <button
                onClick={() => setDeletingId(null)}
                className="px-3 py-1 text-sm bg-white/10 text-muted-foreground rounded hover:bg-white/20 transition-colors"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              <button
                onClick={() => onDownload(file)}
                className="p-2 text-muted-foreground hover:text-primary transition-colors"
                title="Download"
              >
                <Download size={18} />
              </button>
              <button
                onClick={() => onShare(file)}
                className="p-2 text-muted-foreground hover:text-secondary transition-colors"
                title="Share"
              >
                <UserPlus size={18} />
              </button>
              <button
                onClick={() => onDirectLink(file)}
                className="p-2 text-muted-foreground hover:text-amber-500 transition-colors"
                title="Direct Link"
              >
                <Link2 size={18} />
              </button>
              <button
                onClick={() => handleDeleteClick(file)}
                className="p-2 text-muted-foreground hover:text-destructive transition-colors"
                title="Delete"
              >
                <Trash2 size={18} />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
