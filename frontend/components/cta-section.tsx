"use client"

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'

export function CTASection() {
  const [isVisible, setIsVisible] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true)
        }
      },
      { threshold: 0.3 }
    )

    if (ref.current) {
      observer.observe(ref.current)
    }

    return () => observer.disconnect()
  }, [])

  return (
    <section 
      ref={ref}
      className="py-32 px-4 relative z-10 overflow-hidden"
    >
      {/* Background glow */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-[600px] h-[600px] bg-secondary/20 rounded-full blur-[120px] opacity-50" />
      </div>

      <div className="max-w-3xl mx-auto text-center relative">
        <h2 
          className={`
            text-4xl md:text-5xl lg:text-6xl font-light mb-6 tracking-tight transition-all duration-700
            ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}
          `}
        >
          Your files deserve <span className="text-primary">silence</span>.
        </h2>
        
        <p 
          className={`
            text-muted-foreground text-lg mb-10 max-w-xl mx-auto transition-all duration-700
            ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}
          `}
          style={{ transitionDelay: '200ms' }}
        >
          Join thousands who trust VaultFlow to keep their most sensitive files truly private. 
          No compromises, no backdoors.
        </p>

        <div 
          className={`
            flex flex-col sm:flex-row items-center justify-center gap-4 transition-all duration-700
            ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}
          `}
          style={{ transitionDelay: '400ms' }}
        >
          <Link href="/login" className="group relative px-8 py-4 bg-primary text-primary-foreground rounded-lg font-medium transition-all hover:shadow-2xl hover:shadow-primary/30 hover:-translate-y-0.5 overflow-hidden inline-flex">
            <span className="relative z-10 flex items-center gap-2">
              Open Your Vault
              <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </span>
            {/* Glowing border effect */}
            <div className="absolute inset-0 rounded-lg border border-primary/50 opacity-0 group-hover:opacity-100 transition-opacity" style={{ boxShadow: '0 0 20px rgba(0, 229, 204, 0.5)' }} />
          </Link>
          
          <button className="px-8 py-4 border border-border text-muted-foreground rounded-lg font-medium transition-all hover:border-muted-foreground hover:text-foreground">
            Read the Docs
          </button>
        </div>

        {/* Trust badges */}
        <div 
          className={`
            mt-12 flex flex-wrap items-center justify-center gap-6 text-muted-foreground/60 text-xs font-mono transition-all duration-700
            ${isVisible ? 'opacity-100' : 'opacity-0'}
          `}
          style={{ transitionDelay: '600ms' }}
        >
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            SOC 2 Type II
          </div>
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            GDPR Compliant
          </div>
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            Open Source
          </div>
        </div>
      </div>
    </section>
  )
}
