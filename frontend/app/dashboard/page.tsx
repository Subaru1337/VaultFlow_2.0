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
import { useToast } from '@/components/toast-provider'
import { authFetch } from '@/lib/api'
import { ArrowLeft, Plus, Users, Link } from 'lucide-react'

interface FileItem {
  id: string
  name: string
  owner: string
  type: string
  uploadedAt: string
  source?: string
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

  const fetchFiles = useCallback(async () => {
    try {
      const resp = await authFetch('/api/flask/files');
      if (resp.ok) {
        const data = await resp.json();
        setFiles(data.map((f: any) => ({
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

  const fetchFolders = useCallback(async () => {
    try {
      const resp = await authFetch('/api/flask/api/folders');
      if (resp.ok) {
        const data = await resp.json();
        setFolders(data);
      }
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
        const { unlockRsaPrivateKey, hexToArrayBuffer } = await import('@/lib/crypto');
        const userSalt = sessionStorage.getItem('userSalt');
        const rsaPrivateKeyEncHex = sessionStorage.getItem('rsaPrivateKeyEnc');
        if (!userSalt || !rsaPrivateKeyEncHex) throw new Error("Missing keys in session");
        
        const rsaPrivKey = await unlockRsaPrivateKey(password, userSalt, rsaPrivateKeyEncHex);
        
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
        
        const blob = new Blob([decryptedBuffer], {type: 'application/octet-stream'});
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = passwordModal.file.name;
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
          <div className="flex bg-[#0D1117] p-1 rounded-lg border border-white/5 w-fit">
            <button 
              onClick={() => setActiveTab('owned')}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'owned' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
            >
              My Vault
            </button>
            <button 
              onClick={() => setActiveTab('shared')}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'shared' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
            >
              Shared With Me
            </button>
            <button 
              onClick={() => setActiveTab('shared_by_me')}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'shared_by_me' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
            >
              Shared By Me
            </button>
            <button 
              onClick={() => setActiveTab('folders')}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-all duration-200 ${activeTab === 'folders' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"}`}
            >
              Folders
            </button>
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
    </div>
  )
}
