"use client"

import { useEffect, useRef, useState, useCallback } from 'react'

export function EncryptionVisualizer() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isAnimating, setIsAnimating] = useState(true)
  const animationRef = useRef<number>(0)
  const progressRef = useRef(0)

  const hexChars = '0123456789ABCDEF'
  const plainText = ['CONFIDENTIAL', 'DOCUMENT.PDF', '2.4 MB', 'PRIVATE']

  const startAnimation = useCallback(() => {
    progressRef.current = 0
    setIsAnimating(true)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    ctx.scale(dpr, dpr)

    const width = rect.width
    const height = rect.height

    const animate = () => {
      if (!ctx) return

      ctx.clearRect(0, 0, width, height)
      
      const progress = progressRef.current
      const centerX = width / 2
      
      // Document icon (left side)
      const docX = width * 0.15
      const docY = height * 0.3
      const docWidth = 60
      const docHeight = 75

      // Draw document
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'
      ctx.strokeStyle = 'rgba(0, 229, 204, 0.6)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(docX, docY)
      ctx.lineTo(docX + docWidth - 15, docY)
      ctx.lineTo(docX + docWidth, docY + 15)
      ctx.lineTo(docX + docWidth, docY + docHeight)
      ctx.lineTo(docX, docY + docHeight)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Document fold
      ctx.beginPath()
      ctx.moveTo(docX + docWidth - 15, docY)
      ctx.lineTo(docX + docWidth - 15, docY + 15)
      ctx.lineTo(docX + docWidth, docY + 15)
      ctx.stroke()

      // Plain text lines
      ctx.font = '10px JetBrains Mono, monospace'
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, 1 - progress * 2)})`
      plainText.forEach((line, i) => {
        ctx.fillText(line, docX + 8, docY + 25 + i * 14)
      })

      // Cipher stream in the middle
      if (progress > 0.1 && progress < 0.9) {
        const streamProgress = (progress - 0.1) / 0.8
        const streamWidth = width * 0.4
        const streamX = centerX - streamWidth / 2 + streamWidth * streamProgress * 0.5

        ctx.font = '12px JetBrains Mono, monospace'
        
        for (let i = 0; i < 8; i++) {
          const charProgress = (streamProgress * 10 + i) % 1
          const y = height * 0.35 + i * 18
          const alpha = Math.sin(charProgress * Math.PI) * 0.8

          // Random hex characters
          let str = ''
          for (let j = 0; j < 16; j++) {
            str += hexChars[Math.floor(Math.random() * 16)]
          }
          
          ctx.fillStyle = `rgba(0, 229, 204, ${alpha})`
          ctx.fillText(str, streamX + (i % 2) * 20, y)
        }

        // Flow arrows
        const arrowY = height * 0.5
        ctx.strokeStyle = `rgba(0, 229, 204, ${0.3 + Math.sin(Date.now() * 0.003) * 0.2})`
        ctx.lineWidth = 2
        
        for (let i = 0; i < 5; i++) {
          const ax = centerX - 60 + i * 30
          ctx.beginPath()
          ctx.moveTo(ax, arrowY)
          ctx.lineTo(ax + 15, arrowY)
          ctx.lineTo(ax + 10, arrowY - 5)
          ctx.moveTo(ax + 15, arrowY)
          ctx.lineTo(ax + 10, arrowY + 5)
          ctx.stroke()
        }
      }

      // Vault icon (right side)
      const vaultX = width * 0.75
      const vaultY = height * 0.35
      const vaultSize = 70

      const vaultAlpha = Math.min(1, progress * 1.5)
      
      // Vault body
      ctx.fillStyle = `rgba(139, 92, 246, ${vaultAlpha * 0.2})`
      ctx.strokeStyle = `rgba(139, 92, 246, ${vaultAlpha * 0.8})`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(vaultX, vaultY, vaultSize, vaultSize, 8)
      ctx.fill()
      ctx.stroke()

      // Lock icon in vault
      if (progress > 0.5) {
        const lockAlpha = (progress - 0.5) * 2
        const lockX = vaultX + vaultSize / 2
        const lockY = vaultY + vaultSize / 2

        ctx.strokeStyle = `rgba(0, 229, 204, ${lockAlpha})`
        ctx.lineWidth = 3
        
        // Lock shackle
        ctx.beginPath()
        ctx.arc(lockX, lockY - 8, 12, Math.PI, 0)
        ctx.stroke()
        
        // Lock body
        ctx.fillStyle = `rgba(0, 229, 204, ${lockAlpha * 0.3})`
        ctx.beginPath()
        ctx.roundRect(lockX - 15, lockY - 2, 30, 24, 4)
        ctx.fill()
        ctx.stroke()

        // Keyhole
        ctx.fillStyle = `rgba(0, 229, 204, ${lockAlpha})`
        ctx.beginPath()
        ctx.arc(lockX, lockY + 6, 4, 0, Math.PI * 2)
        ctx.fill()
      }

      // Progress update
      if (isAnimating) {
        progressRef.current = Math.min(1, progressRef.current + 0.008)
        if (progressRef.current >= 1) {
          setTimeout(() => {
            progressRef.current = 0
          }, 2000)
        }
      }

      animationRef.current = requestAnimationFrame(animate)
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!prefersReducedMotion) {
      animate()
    }

    return () => {
      cancelAnimationFrame(animationRef.current)
    }
  }, [isAnimating, hexChars, plainText])

  return (
    <div 
      className="relative w-full max-w-xl mx-auto cursor-pointer group"
      onMouseEnter={startAnimation}
      onClick={startAnimation}
      role="img"
      aria-label="Interactive encryption visualization showing a file being encrypted"
    >
      <div className="absolute inset-0 bg-gradient-to-r from-primary/10 via-transparent to-secondary/10 rounded-2xl blur-xl opacity-50 group-hover:opacity-80 transition-opacity" />
      <canvas
        ref={canvasRef}
        className="w-full h-48 md:h-56 rounded-2xl glass"
        style={{ width: '100%', height: 'auto', aspectRatio: '16/7' }}
      />
      <p className="text-center text-muted-foreground text-sm mt-3 font-mono">
        Hover to see encryption in action
      </p>
    </div>
  )
}
