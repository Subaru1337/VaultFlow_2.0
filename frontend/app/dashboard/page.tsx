"use client"

import { useState, useCallback, useEffect } from 'react'
import { DashboardHeader } from '@/components/dashboard/header'
import { UploadZone } from '@/components/dashboard/upload-zone'
import { FileList } from '@/components/dashboard/file-list'
import { PasswordModal } from '@/components/dashboard/password-modal'
import { ShareModal } from '@/components/dashboard/share-modal'
import { DirectLinkModal } from '@/components/dashboard/direct-link-modal'
import { FolderGrid } from '@/components/dashboard/folder-grid'
import { CreateFolderModal } from '@/components/dashboard/create-folder-modal'
import { AddFilesModal } from '@/components/dashboard/add-files-modal'
import { ShareFolderModal } from '@/components/dashboard/share-folder-modal'
import { DirectFolderLinkModal } from '@/components/dashboard/direct-folder-link-modal'
import { BulkMoveModal } from '@/components/dashboard/bulk-move-modal'
import { BulkShareModal } from '@/components/dashboard/bulk-share-modal'
import { useToast } from '@/components/toast-provider'
import { authFetch, consumePrefetch } from '@/lib/api'
import { ArrowLeft, Plus, Users, Link } from 'lucide-react'

interface FileItem {
  id: string
  name: string
  owner: string
  type: string
  uploadedAt: string
  source: string
}

interface FolderItem {
  id: number
  name: string
  file_count: number
  created_at: string
  shared?: boolean
  owner?: string
}

export default function DashboardPage() {
  const { showToast } = useToast()
  const [files, setFiles] = useState<FileItem[]>([])
  const [showUploadZone, setShowUploadZone] = useState(true)
  const [activeTab, setActiveTab] = useState<'owned' | 'shared' | 'shared_by_me' | 'folders'>('owned')
  
  // Folder states
  const [folders, setFolders] = useState<FolderItem[]>([])
  const [openFolder, setOpenFolder] = useState<FolderItem | null>(null)
  const [folderFiles, setFolderFiles] = useState<FileItem[]>([])
  const [createFolderOpen, setCreateFolderOpen] = useState(false)
  const [addFilesOpen, setAddFilesOpen] = useState(false)
  const [shareFolderOpen, setShareFolderOpen] = useState(false)
  const [directFolderLinkOpen, setDirectFolderLinkOpen] = useState(false)

  // Modal states
  const [passwordModal, setPasswordModal] = useState<{ open: boolean; action: 'download' | 'share'; file: FileItem | null }>({
    open: false,
    action: 'download',
    file: null,
  })
  const [shareModal, setShareModal] = useState<{ open: boolean; file: FileItem | null }>({
    open: false,
    file: null,
  })
  const [directLinkModal, setDirectLinkModal] = useState<{ open: boolean; file: FileItem | null }>({
    open: false,
    file: null,
  })

  // Bulk states
  const [bulkMode, setBulkMode] = useState(false)
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set())
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false)
  const [bulkShareOpen, setBulkShareOpen] = useState(false)

  const toggleSelectAll = (selectAll: boolean) => {
    if (selectAll) {
      const ids = files.filter(f => f.source === activeTab).map(f => f.id)
      setSelectedFileIds(new Set(ids))
    } else {
      setSelectedFileIds(new Set())
    }
  }

  const toggleSelect = (fileId: string) => {
    setSelectedFileIds(prev => {
      const next = new Set(prev)
      if (next.has(fileId)) next.delete(fileId)
      else next.add(fileId)
      return next
    })
  }

  const handleBulkDelete = async () => {
    if (!confirm(`Permanently delete ${selectedFileIds.size} files? This cannot be undone.`)) return
    try {
      const response = await authFetch('/api/flask/api/files/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: Array.from(selectedFileIds) })
      })
      const data = await response.json()
      if (response.ok) {
        setFiles(prev => prev.filter(f => !selectedFileIds.has(f.id)))
        showToast(`${data.deleted} files deleted${data.skipped ? ` (${data.skipped} skipped)` : ''}`, 'info')
        setBulkMode(false)
        setSelectedFileIds(new Set())
      } else {
        showToast(data.message || 'Failed to delete files', 'error')
      }
    } catch {
      showToast('Error deleting files', 'error')
    }
  }

  const handleBulkMoveSuccess = (added: number, skipped: number) => {
    showToast(`${added} files added to folder${skipped ? ` (${skipped} skipped)` : ''}`, 'success')
    setBulkMode(false)
    setSelectedFileIds(new Set())
    fetchFolders()
  }

  const handleBulkShareSuccess = (shared: number, skipped: number) => {
    showToast(`${shared} files shared${skipped ? ` (${skipped} skipped)` : ''}`, 'success')
    setBulkMode(false)
    setSelectedFileIds(new Set())
  }

  const fetchFiles = useCallback(async () => {
    try {
      // Try the prefetch cache first (populated during login → redirect transition)
      const cached = await consumePrefetch('files');
      const data = cached ?? await authFetch('/api/flask/files').then(r => r.ok ? r.json() : null);
      if (data) {
        setFiles(data.map((f: any) => ({
          id: f.id.toString(),
          name: f.name,
          owner: f.source === 'owned' ? 'You' : (f.owner || 'Unknown'),
          type: f.name.split('.').pop() || 'bin',
          uploadedAt: new Date(f.date).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
          source: f.source,
          revoked: f.revoked
        })));
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchFolders = useCallback(async () => {
    try {
      // Try the prefetch cache first
      const cached = await consumePrefetch('folders');
      const data = cached ?? await authFetch('/api/flask/api/folders').then(r => r.ok ? r.json() : null);
      if (data) setFolders(data);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchFolderFiles = useCallback(async (folderId: number) => {
    try {
      const resp = await authFetch(`/api/flask/api/folders/${folderId}/files`);
      if (resp.ok) {
        const data = await resp.json();
        setFolderFiles(data.map((f: any) => ({
          id: f.id.toString(),
          name: f.name,
          owner: f.source === 'owned' ? 'You' : (f.owner || 'Unknown'),
          type: f.name.split('.').pop() || 'bin',
          uploadedAt: new Date(f.date).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
          source: f.source
        })));
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    fetchFiles();
    fetchFolders();
  }, [fetchFiles, fetchFolders]);

  const handleUploadComplete = () => {
    fetchFiles()
    showToast('File encrypted and uploaded successfully', 'success')
  }

  const handleDownload = (file: FileItem) => {
    setPasswordModal({ open: true, action: 'download', file })
  }

  const handleShare = (file: FileItem) => {
    setShareModal({ open: true, file })
  }

  const handleDirectLink = (file: FileItem) => {
    setDirectLinkModal({ open: true, file })
  }

  const handleDelete = async (file: FileItem) => {
    if (!confirm('Are you sure you want to permanently delete this file?')) return;
    try {
      const response = await authFetch(`/api/flask/delete/${file.id}`, { method: 'DELETE' })
      if (response.ok) {
        setFiles(prev => prev.filter(f => f.id !== file.id))
        showToast('File deleted successfully', 'info')
      } else {
        const res = await response.json()
        showToast(res.message || 'Failed to delete file', 'error')
      }
    } catch {
      showToast('Error deleting file', 'error')
    }
  }

  const handleRevoke = async (file: FileItem) => {
    if (!confirm(`Are you sure you want to revoke ${file.owner}'s access to this file?`)) return;
    try {
      const response = await authFetch('/api/flask/api/revoke-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_id: file.id, recipient_email: file.owner })
      })
      if (response.ok) {
        showToast('Access revoked successfully', 'success')
        fetchFiles()
      } else {
        const res = await response.json()
        showToast(res.message || 'Failed to revoke access', 'error')
      }
    } catch {
      showToast('Error revoking access', 'error')
    }
  }

  // Folder handlers
  const handleCreateFolder = async (name: string) => {
    try {
      const formData = new FormData()
      formData.append('name', name)
      const resp = await authFetch('/api/flask/api/folders', { method: 'POST', body: formData })
      if (resp.ok) {
        showToast(`Folder '${name}' created`, 'success')
        fetchFolders()
        setCreateFolderOpen(false)
      }
    } catch {
      showToast('Error creating folder', 'error')
    }
  }

  const handleDeleteFolder = async (folder: FolderItem) => {
    try {
      const resp = await authFetch(`/api/flask/api/folders/${folder.id}`, { method: 'DELETE' })
      if (resp.ok) {
        showToast(`Folder '${folder.name}' deleted`, 'info')
        fetchFolders()
      }
    } catch {
      showToast('Error deleting folder', 'error')
    }
  }

  const handleOpenFolder = (folder: FolderItem) => {
    setOpenFolder(folder)
    fetchFolderFiles(folder.id)
  }

  const handleFilesAdded = () => {
    if (openFolder) {
      fetchFolderFiles(openFolder.id)
      fetchFolders()
    }
    showToast('Files added to folder', 'success')
  }

  const handlePasswordUnlock = useCallback(async (password: string): Promise<boolean> => {
    if (passwordModal.action === 'download' && passwordModal.file) {
      try {
        const { getOrUnlockPrivateKey, hexToArrayBuffer } = await import('@/lib/crypto');
        const userSalt = sessionStorage.getItem('userSalt');
        const rsaPrivateKeyEncHex = sessionStorage.getItem('rsaPrivateKeyEnc');
        if (!userSalt || !rsaPrivateKeyEncHex) throw new Error("Missing keys in session");
        
        const rsaPrivKey = await getOrUnlockPrivateKey(password, userSalt, rsaPrivateKeyEncHex);
        
        const fileId = passwordModal.file.id;
        showToast('Decrypting file...', 'info');
        const response = await authFetch(`/api/flask/download/${fileId}`);
        if (!response.ok) throw new Error("Could not download file.");
        
        const userEncryptedAesKeyHex = response.headers.get('X-Encrypted-AES-Key');
        if (!userEncryptedAesKeyHex) throw new Error("Missing encrypted AES key.");
        
        const encryptedBuffer = await response.arrayBuffer();
        
        const encAesKeyBuffer = hexToArrayBuffer(userEncryptedAesKeyHex);
        const rawAesKey = await window.crypto.subtle.decrypt({ name: "RSA-OAEP" }, rsaPrivKey, encAesKeyBuffer);
        const aesKey = await window.crypto.subtle.importKey("raw", rawAesKey, { name: 'AES-GCM' }, false, ['decrypt']);
        
        const iv = encryptedBuffer.slice(0, 12);
        const data = encryptedBuffer.slice(12);
        const decryptedBuffer = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, aesKey, data);
        
        // Decompress if the file was stored with .gz compression flag
        const storedName: string = passwordModal.file.name;
        let finalBuffer: ArrayBuffer = decryptedBuffer;
        let downloadName: string = storedName;
        if (storedName.endsWith('.gz')) {
          try {
            finalBuffer = await new Response(
              new Blob([decryptedBuffer]).stream().pipeThrough(new (window as any).DecompressionStream('gzip'))
            ).arrayBuffer();
            downloadName = storedName.slice(0, -3); // strip .gz
          } catch {
            // Decompression failed — serve raw (shouldn't happen for well-formed data)
            finalBuffer = decryptedBuffer;
            downloadName = storedName;
          }
        }
        
        const blob = new Blob([finalBuffer], {type: 'application/octet-stream'});
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = downloadName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
        
        showToast('File downloaded successfully', 'success')
        setTimeout(() => setPasswordModal({ open: false, action: 'download', file: null }), 500);
        return true;
      } catch (e: any) {
        showToast(e.message || "Decryption failed. Incorrect password?", 'error');
        return false;
      }
    }
    return false;
  }, [passwordModal, showToast])

  return (
    <div className="relative">
      <DashboardHeader 
        title={openFolder ? openFolder.name : "My Vault"} 
        onUploadClick={() => setShowUploadZone(prev => !prev)}
        showUpload={!openFolder && activeTab === 'owned'}
      />

      <div className="p-6 space-y-6">
        {!openFolder && activeTab === 'owned' && showUploadZone && (
          <div className="animate-in fade-in slide-in-from-top-4 duration-300">
            <UploadZone onUploadComplete={handleUploadComplete} />
          </div>
        )}

        {!openFolder && (
          <div className="flex items-center justify-between">
            <div className="flex bg-[#0D1117] p-1 rounded-lg border border-white/5 w-fit">
              <button 
                onClick={() => { setActiveTab('owned'); setBulkMode(false); setSelectedFileIds(new Set()); }}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'owned' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
              >
                My Vault
              </button>
              <button 
                onClick={() => { setActiveTab('shared'); setBulkMode(false); setSelectedFileIds(new Set()); }}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'shared' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
              >
                Shared With Me
              </button>
              <button 
                onClick={() => { setActiveTab('shared_by_me'); setBulkMode(false); setSelectedFileIds(new Set()); }}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'shared_by_me' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
              >
                Shared By Me
              </button>
              <button 
                onClick={() => { setActiveTab('folders'); setBulkMode(false); setSelectedFileIds(new Set()); }}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'folders' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
              >
                Folders
              </button>
            </div>
            {(activeTab === 'owned' || activeTab === 'shared') && (
              <button
                onClick={() => {
                  if (bulkMode) {
                    setBulkMode(false)
                    setSelectedFileIds(new Set())
                  } else {
                    setBulkMode(true)
                  }
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all duration-200"
              >
                {bulkMode ? 'Cancel' : 'Select files'}
              </button>
            )}
          </div>
        )}

        {openFolder ? (
          <div className="animate-in fade-in duration-200">
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => { setOpenFolder(null); setFolderFiles([]); }}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft size={16} />
                Back to Folders
              </button>
              <button
                onClick={() => setAddFilesOpen(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-all duration-200 text-sm font-medium"
              >
                <Plus size={16} />
                Add Files
              </button>
              <button
                onClick={() => setShareFolderOpen(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 transition-all duration-200 text-sm font-medium"
              >
                <Users size={16} />
                Share Folder
              </button>
              <button
                onClick={() => setDirectFolderLinkOpen(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 transition-all duration-200 text-sm font-medium"
              >
                <Link size={16} />
                Direct Link
              </button>
            </div>
            <FileList
              files={folderFiles}
              activeTab="owned"
              onDownload={handleDownload}
              onShare={handleShare}
              onDirectLink={handleDirectLink}
              onDelete={handleDelete}
              onRevoke={handleRevoke}
            />
          </div>
        ) : activeTab === 'folders' ? (
          <FolderGrid
            folders={folders}
            onOpen={handleOpenFolder}
            onCreate={() => setCreateFolderOpen(true)}
            onDelete={handleDeleteFolder}
          />
        ) : (
          <FileList
            files={files.filter(f => f.source === activeTab)}
            activeTab={activeTab}
            onDownload={handleDownload}
            onShare={handleShare}
            onDirectLink={handleDirectLink}
            onDelete={handleDelete}
            onRevoke={handleRevoke}
            bulkMode={bulkMode}
            selectedFileIds={selectedFileIds}
            onToggleSelect={toggleSelect}
            onSelectAll={toggleSelectAll}
          />
        )}
      </div>

      <PasswordModal
        isOpen={passwordModal.open}
        onClose={() => setPasswordModal(prev => ({ ...prev, open: false }))}
        onUnlock={handlePasswordUnlock}
        title={passwordModal.action === 'download' ? 'Unlock Vault to Download' : 'Unlock Vault to Share'}
      />

      <ShareModal
        isOpen={shareModal.open}
        onClose={() => setShareModal({ open: false, file: null })}
        file={shareModal.file}
      />

      <DirectLinkModal
        isOpen={directLinkModal.open}
        onClose={() => setDirectLinkModal({ open: false, file: null })}
        file={directLinkModal.file}
      />

      <CreateFolderModal
        isOpen={createFolderOpen}
        onClose={() => setCreateFolderOpen(false)}
        onCreate={handleCreateFolder}
      />

      {openFolder && (
        <AddFilesModal
          isOpen={addFilesOpen}
          onClose={() => setAddFilesOpen(false)}
          folderId={openFolder.id}
          onFilesAdded={handleFilesAdded}
        />
      )}

      {openFolder && (
        <ShareFolderModal
          isOpen={shareFolderOpen}
          onClose={() => setShareFolderOpen(false)}
          folderId={openFolder.id}
          folderName={openFolder.name}
        />
      )}

      {openFolder && (
        <DirectFolderLinkModal
          isOpen={directFolderLinkOpen}
          onClose={() => setDirectFolderLinkOpen(false)}
          folderId={openFolder.id}
          folderName={openFolder.name}
        />
      )}

      {bulkMode && selectedFileIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-6 py-3 rounded-2xl shadow-lg bg-gray-900 text-white animate-in slide-in-from-bottom-10 fade-in duration-300">
          <span className="text-gray-400 text-sm font-medium">{selectedFileIds.size} file(s) selected</span>
          <div className="w-px h-6 bg-white/10 mx-1" />
          <button onClick={() => setBulkMoveOpen(true)} className="px-3 py-1.5 text-sm hover:bg-white/10 rounded-lg transition-colors">
            Move to folder
          </button>
          <button onClick={() => setBulkShareOpen(true)} className="px-3 py-1.5 text-sm hover:bg-white/10 rounded-lg transition-colors">
            Share
          </button>
          <button onClick={handleBulkDelete} className="px-3 py-1.5 text-sm text-red-400 hover:bg-red-400/10 rounded-lg transition-colors">
            Delete
          </button>
        </div>
      )}

      <BulkMoveModal
        isOpen={bulkMoveOpen}
        onClose={() => setBulkMoveOpen(false)}
        selectedFileIds={selectedFileIds}
        onMoved={handleBulkMoveSuccess}
      />

      <BulkShareModal
        isOpen={bulkShareOpen}
        onClose={() => setBulkShareOpen(false)}
        selectedFiles={files.filter(f => selectedFileIds.has(f.id))}
        onShared={handleBulkShareSuccess}
      />
    </div>
  )
}
