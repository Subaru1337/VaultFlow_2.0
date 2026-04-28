"use client"

import { useState, useCallback, type DragEvent, type ChangeEvent } from 'react'
import { Upload, X, FileIcon, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { authFetch } from '@/lib/api'

interface UploadZoneProps {
  onUploadComplete?: () => void
}

type UploadPhase = 'idle' | 'encrypting' | 'uploading' | 'complete'

export function UploadZone({ onUploadComplete }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [phase, setPhase] = useState<UploadPhase>('idle')
  const [progress, setProgress] = useState(0)

  const handleDragOver = useCallback((e: DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((e: DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const droppedFile = e.dataTransfer.files[0]
    if (droppedFile) setFile(droppedFile)
  }, [])

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (selectedFile) setFile(selectedFile)
  }

  const handleUpload = async () => {
    if (!file) return

    try {
      const rsaPublicKeyStr = sessionStorage.getItem('rsaPublicKey');
      if (!rsaPublicKeyStr) throw new Error("Missing RSA public key. Please login again.");

      const token = sessionStorage.getItem('accessToken') || '';
      if (!token) throw new Error("Session token missing. Please login again.");

      setPhase('encrypting')
      setProgress(10)

      const aesKey = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
      const iv = window.crypto.getRandomValues(new Uint8Array(12));

      // Compress before encrypting — zero-knowledge intact (happens client-side before AES)
      let dataToEncrypt: ArrayBuffer;
      let storedFilename = file.name;
      try {
        const compressed = await new Response(
          file.stream().pipeThrough(new (window as any).CompressionStream('gzip'))
        ).arrayBuffer();
        // Only use compressed data if it's actually smaller
        if (compressed.byteLength < file.size) {
          dataToEncrypt = compressed;
          storedFilename = file.name + '.gz';
        } else {
          dataToEncrypt = await file.arrayBuffer();
        }
      } catch {
        // CompressionStream not supported — fall back to raw
        dataToEncrypt = await file.arrayBuffer();
      }

      setProgress(50)
      const encContent = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, aesKey, dataToEncrypt);
      const encFile = new Uint8Array(iv.length + encContent.byteLength);
      encFile.set(iv);
      encFile.set(new Uint8Array(encContent), iv.length);

      setProgress(80)
      const publicJwk = JSON.parse(rsaPublicKeyStr);
      const rsaPubKey = await window.crypto.subtle.importKey("jwk", publicJwk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
      const rawAesKey = await window.crypto.subtle.exportKey("raw", aesKey);
      const encryptedAesKeyBuffer = await window.crypto.subtle.encrypt({ name: "RSA-OAEP" }, rsaPubKey, rawAesKey);

      const { arrayBufferToHex, uploadInChunks } = await import('@/lib/crypto');
      const encryptedAesKeyHex = arrayBufferToHex(encryptedAesKeyBuffer);

      setProgress(100)
      setPhase('uploading')

      await uploadInChunks(
        encFile.buffer,
        encryptedAesKeyHex,
        storedFilename,    // includes .gz suffix when compressed
        token,
        (pct) => setProgress(Math.round(pct * 100))
      );

      setPhase('complete')
      await new Promise(r => setTimeout(r, 1000))
    } catch (e: any) {
      console.error(e);
      alert(e.message || "An error occurred during upload.");
    } finally {
      setFile(null)
      setPhase('idle')
      setProgress(0)
      onUploadComplete?.()
    }
  }


  const clearFile = () => {
    setFile(null)
    setPhase('idle')
  }

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  return (
    <div className="glass rounded-xl p-6">
      {/* Drop zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "relative border-2 border-dashed rounded-xl p-8 transition-all duration-200 text-center",
          isDragging 
            ? "border-primary bg-primary/5" 
            : "border-primary/30 hover:border-primary/50",
          file && "border-solid border-primary/50"
        )}
      >
        {!file ? (
          <>
            <Upload 
              size={48} 
              className={cn(
                "mx-auto mb-4 text-muted-foreground transition-transform duration-200",
                isDragging && "scale-110 text-primary"
              )} 
            />
            <p className="text-foreground mb-1">
              Drop files here or click to browse
            </p>
            <p className="text-sm text-muted-foreground">
              Files encrypted before leaving your browser
            </p>
            <input
              type="file"
              onChange={handleFileSelect}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </>
        ) : (
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-lg bg-primary/20 flex items-center justify-center">
              <FileIcon size={24} className="text-primary" />
            </div>
            <div className="flex-1 text-left">
              <p className="font-medium truncate">{file.name}</p>
              <p className="text-sm text-muted-foreground">{formatSize(file.size)}</p>
            </div>
            {phase === 'idle' && (
              <button
                onClick={clearFile}
                className="p-2 text-muted-foreground hover:text-destructive transition-colors"
              >
                <X size={20} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Progress */}
      {phase !== 'idle' && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className={cn(
              "font-mono",
              phase === 'complete' ? "text-emerald-500" : "text-muted-foreground"
            )}>
              {phase === 'encrypting' && 'Encrypting...'}
              {phase === 'uploading' && (
              <span>
                Uploading... {progress}%
              </span>
            )}
              {phase === 'complete' && (
                <span className="flex items-center gap-2">
                  <Check size={16} /> Complete
                </span>
              )}
            </span>
            <span className="text-muted-foreground">{progress}%</span>
          </div>
          <div className="h-1 bg-white/10 rounded-full overflow-hidden">
            <div 
              className={cn(
                "h-full transition-all duration-100",
                phase === 'complete' ? "bg-emerald-500" : "bg-primary"
              )}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Upload button */}
      {file && phase === 'idle' && (
        <button
          onClick={handleUpload}
          className="mt-4 w-full py-3 rounded-lg bg-primary text-primary-foreground hover:shadow-[0_0_20px_rgba(0,229,204,0.3)] transition-all duration-200 font-medium"
        >
          Encrypt & Upload
        </button>
      )}
    </div>
  )
}
