"use client"

import { useState, useEffect } from 'react'
import { Bell, Upload } from 'lucide-react'
import { authFetch } from '@/lib/api'

interface HeaderProps {
  title: string
  onUploadClick?: () => void
  showUpload?: boolean
}

export function DashboardHeader({ title, onUploadClick, showUpload = true }: HeaderProps) {
  const [notification, setNotification] = useState<string | null>(null)
  const [showDropdown, setShowDropdown] = useState(false)
  
  useEffect(() => {
    const checkShares = async () => {
      try {
        const res = await authFetch('/api/flask/files')
        if (res.ok) {
          const files = await res.json()
          const sharedFiles = files.filter((f: any) => f.source === 'shared')
          if (sharedFiles.length > 0) {
            const latest = sharedFiles[0]
            const seenId = localStorage.getItem('lastSeenShareId')
            if (seenId !== latest.id.toString()) {
              setNotification(`A file was securely shared with you by ${latest.owner}!`)
              localStorage.setItem('pendingShareId', latest.id.toString())
            }
          }
        }
      } catch (e) {}
    }
    checkShares()
  }, [])
  
  const handleBellClick = () => {
    setShowDropdown(!showDropdown)
    if (notification) {
      const pending = localStorage.getItem('pendingShareId')
      if (pending) {
        localStorage.setItem('lastSeenShareId', pending)
      }
      setTimeout(() => setNotification(null), 3000)
    }
  }

  return (
    <header className="h-16 border-b border-white/5 flex items-center justify-between px-6 z-40 bg-background relative">
      <h1 className="text-xl font-semibold">{title}</h1>
      
      <div className="flex items-center gap-3">
        {showUpload && (
          <button
            onClick={onUploadClick}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:shadow-[0_0_20px_rgba(0,229,204,0.3)] transition-all duration-200 text-sm font-medium"
          >
            <Upload size={16} />
            Encrypt & Upload
          </button>
        )}
        
        <div className="relative">
          <button onClick={handleBellClick} className="relative p-2 text-muted-foreground hover:text-foreground transition-colors">
            <Bell size={20} />
            {notification && <span className="absolute top-1 right-1 w-2 h-2 bg-primary rounded-full" />}
          </button>
          
          {showDropdown && notification && (
            <div className="absolute right-0 mt-2 w-64 p-3 bg-[#0a0e14] border border-white/10 rounded-lg shadow-xl z-50 animate-in fade-in slide-in-from-top-2">
              <p className="text-sm text-foreground">{notification}</p>
            </div>
          )}
          {showDropdown && !notification && (
            <div className="absolute right-0 mt-2 w-64 p-3 bg-[#0a0e14] border border-white/10 rounded-lg shadow-xl z-50 animate-in fade-in slide-in-from-top-2">
               <p className="text-sm text-muted-foreground text-center">No new notifications</p>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
