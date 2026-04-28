"use client"

import { Lock } from 'lucide-react'
import { cn } from '@/lib/utils'

interface VaultLogoProps {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  showGlow?: boolean
}

export function VaultLogo({ className, size = 'md', showGlow = false }: VaultLogoProps) {
  const sizes = {
    sm: { text: 'text-lg', icon: 14 },
    md: { text: 'text-xl', icon: 18 },
    lg: { text: 'text-2xl', icon: 22 },
  }

  return (
    <div 
      className={cn(
        "flex items-center gap-2 font-mono font-semibold text-primary",
        showGlow && "drop-shadow-[0_0_10px_rgba(0,229,204,0.5)]",
        sizes[size].text,
        className
      )}
    >
      <Lock size={sizes[size].icon} className="text-primary" />
      <span>VaultFlow</span>
    </div>
  )
}
