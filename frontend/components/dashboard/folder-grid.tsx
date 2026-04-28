"use client"

import { useState } from 'react'
import { FolderOpen, Plus, Trash2 } from 'lucide-react'

interface FolderItem {
  id: number
  name: string
  file_count: number
  created_at: string
  shared?: boolean
  owner?: string
}

interface FolderGridProps {
  folders: FolderItem[]
  onOpen: (folder: FolderItem) => void
  onCreate: () => void
  onDelete: (folder: FolderItem) => void
}

export function FolderGrid({ folders, onOpen, onCreate, onDelete }: FolderGridProps) {
  const [deletingId, setDeletingId] = useState<number | null>(null)

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          Your Folders
          <span className="text-xs font-mono bg-white/10 px-2 py-0.5 rounded-full">
            {folders.length}
          </span>
        </h2>
        <button
          onClick={onCreate}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-all duration-200 text-sm font-medium"
        >
          <Plus size={16} />
          New Folder
        </button>
      </div>

      {folders.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-white/10 rounded-xl">
          <FolderOpen className="mx-auto h-12 w-12 text-muted-foreground mb-4 opacity-50" />
          <h3 className="text-lg font-medium text-muted-foreground mb-2">No folders yet</h3>
          <p className="text-sm text-muted-foreground/70 mb-4">Create a folder to organize your encrypted files</p>
          <button
            onClick={onCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-all text-sm font-medium"
          >
            <Plus size={16} />
            Create your first folder
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {folders.map((folder, index) => (
            <div
              key={`${folder.id}-${index}`}
              className="group relative bg-[#0D1117] border border-white/5 rounded-xl p-4 cursor-pointer hover:border-primary/30 hover:bg-white/[0.02] hover:-translate-y-1 transition-all duration-200"
              onClick={() => onOpen(folder)}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <FolderOpen size={20} className="text-primary" />
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    if (deletingId === folder.id) {
                      onDelete(folder)
                      setDeletingId(null)
                    } else {
                      setDeletingId(folder.id)
                      setTimeout(() => setDeletingId(null), 3000)
                    }
                  }}
                  className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all duration-200"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <h3 className="font-medium text-sm truncate mb-1">
                {folder.name}
                {folder.shared && (
                  <span className="ml-2 text-[10px] uppercase font-bold tracking-wider bg-primary/20 text-primary px-2 py-0.5 rounded-full">
                    Shared
                  </span>
                )}
              </h3>
              <p className="text-xs text-muted-foreground">
                {folder.shared ? `From: ${folder.owner}` : `${folder.file_count} ${folder.file_count === 1 ? 'file' : 'files'}`}
              </p>
              {deletingId === folder.id && (
                <div 
                  className="absolute inset-0 bg-[#0D1117]/95 rounded-xl flex items-center justify-center animate-in fade-in duration-200 cursor-pointer z-10"
                  onClick={(e) => {
                    e.stopPropagation()
                    onDelete(folder)
                    setDeletingId(null)
                  }}
                >
                  <span className="text-xs text-destructive font-medium">Click to confirm delete</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
