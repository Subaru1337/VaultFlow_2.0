"use client"

import { useEffect, useRef, useState } from 'react'

const steps = [
  {
    title: 'Encrypted here',
    description: 'Your files are encrypted in your browser before leaving your device.',
    icon: (
      <svg className="w-12 h-12" viewBox="0 0 48 48" fill="none">
        <rect x="8" y="12" width="32" height="28" rx="2" stroke="currentColor" strokeWidth="2" />
        <rect x="12" y="8" width="24" height="4" rx="1" stroke="currentColor" strokeWidth="2" />
        <circle cx="24" cy="26" r="3" fill="currentColor" />
        <rect x="14" y="32" width="20" height="2" rx="1" fill="currentColor" opacity="0.5" />
        <rect x="14" y="36" width="14" height="2" rx="1" fill="currentColor" opacity="0.5" />
      </svg>
    ),
  },
  {
    title: 'Travels sealed',
    description: 'Data moves through our servers completely encrypted, unreadable.',
    icon: (
      <svg className="w-12 h-12" viewBox="0 0 48 48" fill="none">
        <path d="M8 24h32" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
        <rect x="18" y="16" width="12" height="16" rx="2" stroke="currentColor" strokeWidth="2" />
        <path d="M24 12v4M24 32v4" stroke="currentColor" strokeWidth="2" />
        <circle cx="24" cy="24" r="2" fill="currentColor" />
        <path d="M21 24h-2M29 24h-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: 'Stored blind',
    description: 'We store your data without ever being able to see its contents.',
    icon: (
      <svg className="w-12 h-12" viewBox="0 0 48 48" fill="none">
        <rect x="12" y="8" width="24" height="32" rx="2" stroke="currentColor" strokeWidth="2" />
        <path d="M18 16h12M18 22h12M18 28h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        <circle cx="24" cy="38" r="6" stroke="currentColor" strokeWidth="2" />
        <path d="M20 38h8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M28 34l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
]

export function ZeroKnowledgeExplainer() {
  const [activeStep, setActiveStep] = useState(0)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          // Auto-advance through steps
          const interval = setInterval(() => {
            setActiveStep((prev) => (prev + 1) % steps.length)
          }, 3000)
          return () => clearInterval(interval)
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
    <section ref={ref} className="py-24 px-4 relative z-10">
      <div className="max-w-5xl mx-auto">
        <h2 className="text-3xl md:text-4xl font-light text-center mb-4 tracking-tight">
          True <span className="text-primary">Zero-Knowledge</span> Security
        </h2>
        <p className="text-muted-foreground text-center mb-16 max-w-2xl mx-auto">
          Your data&apos;s journey from device to cloud, always protected.
        </p>

        <div className="flex flex-col md:flex-row items-center justify-center gap-4 md:gap-0">
          {steps.map((step, index) => (
            <div key={index} className="flex items-center">
              <button
                onClick={() => setActiveStep(index)}
                className={`
                  flex flex-col items-center p-6 rounded-xl transition-all duration-500
                  ${activeStep === index 
                    ? 'glass text-primary scale-105' 
                    : 'text-muted-foreground hover:text-foreground'
                  }
                `}
                aria-label={`Step ${index + 1}: ${step.title}`}
              >
                <div className={`
                  mb-4 transition-all duration-500
                  ${activeStep === index ? 'animate-pulse-glow' : ''}
                `}>
                  {step.icon}
                </div>
                <span className="text-lg font-medium mb-2">{step.title}</span>
                <span className={`
                  text-sm text-center max-w-48 transition-opacity duration-300
                  ${activeStep === index ? 'opacity-100' : 'opacity-50'}
                `}>
                  {step.description}
                </span>
              </button>

              {index < steps.length - 1 && (
                <div className="hidden md:flex items-center mx-4">
                  <div className={`
                    w-16 h-0.5 transition-all duration-500
                    ${activeStep > index ? 'bg-primary' : 'bg-border'}
                  `} />
                  <svg 
                    className={`w-4 h-4 -ml-1 transition-colors duration-500 ${activeStep > index ? 'text-primary' : 'text-border'}`} 
                    fill="currentColor" 
                    viewBox="0 0 20 20"
                  >
                    <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Step indicators for mobile */}
        <div className="flex justify-center gap-2 mt-8 md:hidden">
          {steps.map((_, index) => (
            <button
              key={index}
              onClick={() => setActiveStep(index)}
              className={`
                w-2 h-2 rounded-full transition-all duration-300
                ${activeStep === index ? 'bg-primary w-6' : 'bg-muted-foreground/30'}
              `}
              aria-label={`Go to step ${index + 1}`}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
