"use client"

import { useState, useEffect, useCallback } from 'react'

export function EphemeralLinkDemo() {
  const [filename, setFilename] = useState('confidential-report.pdf')
  const [expiry, setExpiry] = useState<'5min' | '1hour' | '24hour'>('5min')
  const [generatedLink, setGeneratedLink] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [countdown, setCountdown] = useState(5)
  const [isDestroyed, setIsDestroyed] = useState(false)
  const [typedChars, setTypedChars] = useState(0)

  const generateRandomLink = useCallback(() => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    let result = 'vault.flow/s/'
    for (let i = 0; i < 24; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return result
  }, [])

  const handleGenerate = useCallback(() => {
    if (!filename.trim()) return
    
    setIsGenerating(true)
    setGeneratedLink('')
    setIsDestroyed(false)
    setCountdown(5)
    setTypedChars(0)

    // Simulate link generation
    setTimeout(() => {
      const link = generateRandomLink()
      setGeneratedLink(link)
      setIsGenerating(false)
    }, 800)
  }, [filename, generateRandomLink])

  // Typewriter effect
  useEffect(() => {
    if (!generatedLink || isGenerating) return
    
    if (typedChars < generatedLink.length) {
      const timer = setTimeout(() => {
        setTypedChars((prev) => prev + 1)
      }, 30)
      return () => clearTimeout(timer)
    }
  }, [generatedLink, typedChars, isGenerating])

  // Countdown timer
  useEffect(() => {
    if (!generatedLink || isGenerating || typedChars < generatedLink.length) return

    if (countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown((prev) => prev - 1)
      }, 1000)
      return () => clearTimeout(timer)
    } else if (countdown === 0 && !isDestroyed) {
      setIsDestroyed(true)
    }
  }, [generatedLink, countdown, isGenerating, typedChars, isDestroyed])

  const displayedLink = generatedLink.slice(0, typedChars)

  return (
    <section className="py-24 px-4 relative z-10 bg-muted/20">
      <div className="max-w-2xl mx-auto">
        <h2 className="text-3xl md:text-4xl font-light text-center mb-4 tracking-tight">
          <span className="text-primary">Ephemeral</span> Links
        </h2>
        <p className="text-muted-foreground text-center mb-12 max-w-xl mx-auto">
          Share files with self-destructing links. Once viewed or expired, they&apos;re gone forever.
        </p>

        <div className="glass rounded-2xl p-6 md:p-8">
          <div className="space-y-6">
            {/* Filename input */}
            <div>
              <label htmlFor="filename" className="block text-sm font-medium text-muted-foreground mb-2 font-mono">
                FILE NAME
              </label>
              <input
                id="filename"
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                className="w-full bg-input border border-border rounded-lg px-4 py-3 text-foreground font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all"
                placeholder="Enter filename..."
              />
            </div>

            {/* Expiry selection */}
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-2 font-mono">
                EXPIRES AFTER
              </label>
              <div className="flex gap-2">
                {[
                  { value: '5min' as const, label: '5 min' },
                  { value: '1hour' as const, label: '1 hour' },
                  { value: '24hour' as const, label: '24 hours' },
                ].map((option) => (
                  <button
                    key={option.value}
                    onClick={() => setExpiry(option.value)}
                    className={`
                      flex-1 py-2 px-4 rounded-lg font-mono text-sm transition-all
                      ${expiry === option.value 
                        ? 'bg-primary text-primary-foreground' 
                        : 'bg-input border border-border text-muted-foreground hover:border-primary/50'
                      }
                    `}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Generate button */}
            <button
              onClick={handleGenerate}
              disabled={isGenerating || !filename.trim()}
              className="w-full py-3 px-6 bg-primary text-primary-foreground rounded-lg font-medium transition-all hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isGenerating ? (
                <>
                  <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Generating...
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                  </svg>
                  Generate Secure Link
                </>
              )}
            </button>

            {/* Generated link display */}
            {generatedLink && (
              <div className="mt-6 space-y-4">
                <div className={`
                  relative p-4 rounded-lg bg-background/50 border transition-all duration-500
                  ${isDestroyed 
                    ? 'border-destructive/50' 
                    : 'border-primary/30'
                  }
                `}>
                  {isDestroyed ? (
                    <div className="flex items-center gap-3">
                      <svg className="w-5 h-5 text-destructive" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                      </svg>
                      <span className="font-mono text-sm text-destructive">
                        Link destroyed — access revoked
                      </span>
                    </div>
                  ) : (
                    <>
                      <code className="font-mono text-sm text-primary break-all">
                        {displayedLink}
                        <span className="animate-pulse">|</span>
                      </code>
                      {typedChars >= generatedLink.length && (
                        <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          <span className="font-mono">
                            Self-destructs in <span className="text-destructive font-bold">{countdown}s</span>
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {isDestroyed && (
                  <button
                    onClick={handleGenerate}
                    className="w-full py-2 px-4 border border-border rounded-lg text-sm text-muted-foreground hover:text-foreground hover:border-primary/50 transition-all"
                  >
                    Generate new link
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
