"use client"

import { useMemo } from 'react'
import { cn } from '@/lib/utils'

interface PasswordStrengthProps {
  password: string
}

export function PasswordStrength({ password }: PasswordStrengthProps) {
  const { strength, label, color, width } = useMemo(() => {
    let score = 0
    
    if (password.length >= 8) score++
    if (password.length >= 12) score++
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++
    if (/\d/.test(password)) score++
    if (/[^a-zA-Z0-9]/.test(password)) score++

    const levels = [
      { strength: 0, label: 'Very Weak', color: 'bg-red-500', width: 'w-1/5' },
      { strength: 1, label: 'Weak', color: 'bg-orange-500', width: 'w-2/5' },
      { strength: 2, label: 'Medium', color: 'bg-yellow-500', width: 'w-3/5' },
      { strength: 3, label: 'Strong', color: 'bg-green-500', width: 'w-4/5' },
      { strength: 4, label: 'Very Strong', color: 'bg-emerald-500', width: 'w-full' },
    ]

    const level = Math.min(score, 4)
    return levels[level]
  }, [password])

  if (!password) return null

  return (
    <div className="space-y-1.5">
      <div className="h-1 bg-white/10 rounded-full overflow-hidden">
        <div 
          className={cn(
            "h-full transition-all duration-300 rounded-full",
            color,
            width
          )}
        />
      </div>
      <p className={cn(
        "text-xs font-mono transition-colors duration-300",
        color.replace('bg-', 'text-')
      )}>
        Strength: {label}
      </p>
    </div>
  )
}
