"use client"

import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import { EncryptionVisualizer } from './encryption-visualizer'

export function Hero() {
  const [isVisible, setIsVisible] = useState(false)
  const [glitchActive, setGlitchActive] = useState(false)
  const heroRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setIsVisible(true)
    // Trigger glitch effect after initial animation
    const glitchTimer = setTimeout(() => {
      setGlitchActive(true)
      setTimeout(() => setGlitchActive(false), 600)
    }, 1200)
    return () => clearTimeout(glitchTimer)
  }, [])

  const headlineWords = ['Your', 'files.', 'Truly', 'Encrypted.']

  return (
    <section 
      ref={heroRef}
      className="relative min-h-screen flex flex-col items-center justify-center px-4 pt-24 pb-16"
    >
      <div className="max-w-4xl mx-auto text-center relative z-10">
        {/* Animated Headline */}
        <h1 className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-extralight tracking-tight mb-6">
          {headlineWords.map((word, wordIndex) => (
            <span key={wordIndex} className="inline-block mr-4 last:mr-0">
              {word.split('').map((char, charIndex) => (
                <span
                  key={charIndex}
                  className={`
                    inline-block transition-all
                    ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}
                    ${word === 'Encrypted.' && glitchActive ? 'animate-glitch' : ''}
                    ${word === 'Encrypted.' ? 'text-primary' : 'text-foreground'}
                  `}
                  style={{
                    transitionDelay: `${wordIndex * 200 + charIndex * 40}ms`,
                    transitionDuration: '600ms',
                    transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  {char}
                </span>
              ))}
            </span>
          ))}
        </h1>

        {/* Tagline */}
        <p 
          className={`
            text-xl md:text-2xl text-muted-foreground font-light mb-4 transition-all duration-700
            ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}
          `}
          style={{ transitionDelay: '1000ms' }}
        >
          Your files. Your Keys. Your Privacy.
        </p>

        {/* Subtitle */}
        <p 
          className={`
            text-muted-foreground max-w-2xl mx-auto mb-10 font-mono text-sm transition-all duration-700
            ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}
          `}
          style={{ transitionDelay: '1200ms' }}
        >
          Zero-knowledge encrypted storage where even we can&apos;t see your data. 
          Military-grade AES-256 encryption, client-side processing, ephemeral sharing.
        </p>

        {/* CTA Buttons */}
        <div 
          className={`
            flex flex-col sm:flex-row items-center justify-center gap-4 mb-16 transition-all duration-700
            ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}
          `}
          style={{ transitionDelay: '1400ms' }}
        >
          <Link href="/login" className="group relative px-8 py-4 bg-primary text-primary-foreground rounded-lg font-medium transition-all hover:shadow-2xl hover:shadow-primary/30 hover:-translate-y-0.5 inline-flex">
            <span className="relative z-10 flex items-center gap-2">
              Open Your Vault
              <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </span>
            <div className="absolute inset-0 rounded-lg bg-primary opacity-0 group-hover:opacity-100 blur-xl transition-opacity" />
          </Link>
          <button className="px-8 py-4 border border-border text-foreground rounded-lg font-medium transition-all hover:border-primary/50 hover:text-primary">
            Read the Docs
          </button>
        </div>

        {/* Encryption Visualizer */}
        <div 
          className={`
            transition-all duration-1000
            ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}
          `}
          style={{ transitionDelay: '1600ms' }}
        >
          <EncryptionVisualizer />
        </div>
      </div>


    </section>
  )
}
