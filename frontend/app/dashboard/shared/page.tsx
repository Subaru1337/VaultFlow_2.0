"use client"

import { useState } from 'react'
import { Download, Lock, FileText, Image, FileSpreadsheet, File } from 'lucide-react'
import { DashboardHeader } from '@/components/dashboard/header'
import { PasswordModal } from '@/components/dashboard/password-modal'
import { useToast } from '@/components/toast-provider'
import { cn } from '@/lib/utils'

interface SharedFile {
  id: string
  name: string
  size: string
  type: string
  sharedBy: string
  sharedAt: string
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

// Demo shared files
const sharedFiles: SharedFile[] = [
  { id: '1', name: 'q4-projections.xlsx', size: '1.8 MB', type: 'xlsx', sharedBy: 'alex@company.com', sharedAt: '2024-01-14' },
  { id: '2', name: 'brand-assets.zip', size: '12.4 MB', type: 'zip', sharedBy: 'design@agency.co', sharedAt: '2024-01-10' },
]

export default function SharedPage() {
  const { showToast } = useToast()
  const [passwordModal, setPasswordModal] = useState<{ open: boolean; file: SharedFile | null }>({
    open: false,
    file: null,
  })

  const handleDownload = (file: SharedFile) => {
    setPasswordModal({ open: true, file })
  }

  const handlePasswordUnlock = async (password: string): Promise<boolean> => {
    await new Promise(r => setTimeout(r, 800))
    
    if (password.length >= 4) {
      showToast('Download started', 'success')
      return true
    }
    return false
  }

  return (
    <div>
      <DashboardHeader title="Shared With Me" showUpload={false} />

      <div className="p-6">
        {sharedFiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mb-4">
              <Lock size={32} className="text-muted-foreground" />
            </div>
            <h3 className="text-lg font-medium mb-2">No files shared yet</h3>
            <p className="text-muted-foreground text-sm">No files have been shared with you yet.</p>
          </div>
        ) : (
          <div className="space-y-2">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
              Shared Files
              <span className="text-xs bg-white/10 px-2 py-0.5 rounded-full text-muted-foreground">
                {sharedFiles.length}
              </span>
            </h2>

            {sharedFiles.map(file => (
              <div
                key={file.id}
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
                    <span className="text-xs px-2 py-0.5 rounded bg-secondary/20 text-secondary">
                      Received
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {file.size} • Shared by {file.sharedBy}
                  </p>
                </div>

                {/* Date */}
                <p className="text-sm text-muted-foreground font-mono hidden sm:block">
                  {file.sharedAt}
                </p>

                {/* Download button */}
                <button
                  onClick={() => handleDownload(file)}
                  className={cn(
                    "p-2 text-muted-foreground hover:text-primary transition-colors",
                    "opacity-0 group-hover:opacity-100"
                  )}
                  title="Download"
                >
                  <Download size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <PasswordModal
        isOpen={passwordModal.open}
        onClose={() => setPasswordModal({ open: false, file: null })}
        onUnlock={handlePasswordUnlock}
        title="Unlock Vault to Download"
      />
    </div>
  )
}
