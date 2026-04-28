"use client"

import { useEffect, useRef, useState } from 'react'

const metrics = [
  { label: 'AES Encryption', value: 256, suffix: '-bit' },
  { label: 'PBKDF2 Iterations', value: 390000, suffix: '', format: true },
  { label: 'Plaintext on Server', value: 0, suffix: '' },
  { label: 'RSA Key Wrapping', value: 2048, suffix: '-bit' },
]

function AnimatedCounter({ 
  value, 
  suffix, 
  format, 
  isVisible 
}: { 
  value: number
  suffix: string
  format?: boolean
  isVisible: boolean 
}) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!isVisible) return

    const duration = 2000
    const steps = 60
    const increment = value / steps
    let current = 0
    
    const timer = setInterval(() => {
      current += increment
      if (current >= value) {
        setCount(value)
        clearInterval(timer)
      } else {
        setCount(Math.floor(current))
      }
    }, duration / steps)

    return () => clearInterval(timer)
  }, [isVisible, value])

  const displayValue = format 
    ? count.toLocaleString() 
    : count.toString()

  return (
    <span className="tabular-nums">
      {displayValue}{suffix}
    </span>
  )
}

export function TrustMetrics() {
  const [isVisible, setIsVisible] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true)
        }
      },
      { threshold: 0.5 }
    )

    if (ref.current) {
      observer.observe(ref.current)
    }

    return () => observer.disconnect()
  }, [])

  return (
    <section 
      ref={ref}
      className="py-12 px-4 relative z-10 border-y border-border/50"
    >
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap justify-center items-center gap-8 md:gap-0 md:divide-x divide-border/50">
          {metrics.map((metric, index) => (
            <div 
              key={index}
              className="flex flex-col items-center px-8 py-4"
            >
              <span className="text-3xl md:text-4xl font-light text-primary font-mono">
                <AnimatedCounter 
                  value={metric.value} 
                  suffix={metric.suffix}
                  format={metric.format}
                  isVisible={isVisible}
                />
              </span>
              <span className="text-muted-foreground text-sm mt-1 font-mono tracking-wide">
                {metric.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
