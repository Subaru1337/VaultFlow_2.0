"use client"

import { useEffect, useRef, useCallback } from 'react'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  baseX: number
  baseY: number
  pulsePhase: number
}

export function ParticleMesh() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<Particle[]>([])
  const mouseRef = useRef({ x: 0, y: 0 })
  const animationRef = useRef<number>(0)

  const initParticles = useCallback((width: number, height: number) => {
    const isMobile = width < 768
    const particleCount = isMobile ? 40 : 80
    const particles: Particle[] = []

    for (let i = 0; i < particleCount; i++) {
      const x = Math.random() * width
      const y = Math.random() * height
      particles.push({
        x,
        y,
        baseX: x,
        baseY: y,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        pulsePhase: Math.random() * Math.PI * 2,
      })
    }
    particlesRef.current = particles
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resizeCanvas = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
      initParticles(canvas.width, canvas.height)
    }

    resizeCanvas()
    window.addEventListener('resize', resizeCanvas)

    const handleMouseMove = (e: MouseEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('mousemove', handleMouseMove)

    const animate = () => {
      if (!ctx || !canvas) return

      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const time = Date.now() * 0.001
      const particles = particlesRef.current
      const connectionDistance = canvas.width < 768 ? 120 : 180

      // Update and draw particles
      particles.forEach((p, i) => {
        // Mouse repulsion effect - particles push away from cursor
        const dx = p.x - mouseRef.current.x
        const dy = p.y - mouseRef.current.y
        const dist = Math.sqrt(dx * dx + dy * dy)
        const maxDist = 150

        if (dist < maxDist && dist > 0) {
          // Push particles away from cursor
          const force = (1 - dist / maxDist) * 2
          const angle = Math.atan2(dy, dx)
          p.vx += Math.cos(angle) * force * 0.1
          p.vy += Math.sin(angle) * force * 0.1
        }

        // Return to base position with spring effect
        const returnForce = 0.01
        p.vx += (p.baseX - p.x) * returnForce
        p.vy += (p.baseY - p.y) * returnForce

        // Apply friction to prevent infinite acceleration
        p.vx *= 0.95
        p.vy *= 0.95

        // Update position
        p.x += p.vx
        p.y += p.vy

        // Soft boundary - particles slow down near edges
        const padding = 50
        if (p.x < padding) p.vx += 0.1
        if (p.x > canvas.width - padding) p.vx -= 0.1
        if (p.y < padding) p.vy += 0.1
        if (p.y > canvas.height - padding) p.vy -= 0.1

        // Keep in bounds
        p.x = Math.max(0, Math.min(canvas.width, p.x))
        p.y = Math.max(0, Math.min(canvas.height, p.y))

        // Pulse effect
        const pulse = Math.sin(time * 2 + p.pulsePhase) * 0.5 + 0.5
        const alpha = 0.3 + pulse * 0.4

        // Draw particle
        ctx.beginPath()
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(0, 229, 204, ${alpha})`
        ctx.fill()

        // Draw connections
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j]
          const connDx = p.x - p2.x
          const connDy = p.y - p2.y
          const connDist = Math.sqrt(connDx * connDx + connDy * connDy)

          if (connDist < connectionDistance) {
            const lineAlpha = (1 - connDist / connectionDistance) * 0.15
            ctx.beginPath()
            ctx.moveTo(p.x, p.y)
            ctx.lineTo(p2.x, p2.y)
            ctx.strokeStyle = `rgba(0, 229, 204, ${lineAlpha})`
            ctx.lineWidth = 1
            ctx.stroke()
          }
        }
      })

      animationRef.current = requestAnimationFrame(animate)
    }

    // Check for reduced motion preference
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!prefersReducedMotion) {
      animate()
    } else {
      // Draw static frame for reduced motion
      const particles = particlesRef.current
      particles.forEach((p, i) => {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(0, 229, 204, 0.5)'
        ctx.fill()

        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j]
          const dx = p.x - p2.x
          const dy = p.y - p2.y
          const dist = Math.sqrt(dx * dx + dy * dy)

          if (dist < 150) {
            ctx.beginPath()
            ctx.moveTo(p.x, p.y)
            ctx.lineTo(p2.x, p2.y)
            ctx.strokeStyle = `rgba(0, 229, 204, ${(1 - dist / 150) * 0.15})`
            ctx.stroke()
          }
        }
      })
    }

    return () => {
      window.removeEventListener('resize', resizeCanvas)
      window.removeEventListener('mousemove', handleMouseMove)
      cancelAnimationFrame(animationRef.current)
    }
  }, [initParticles])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-0"
      aria-hidden="true"
    />
  )
}
