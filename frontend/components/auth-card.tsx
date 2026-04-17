"use client"

import { type ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface AuthCardProps {
  children: ReactNode
  className?: string
}

export function AuthCard({ children, className }: AuthCardProps) {
  return (
    <div
      className={cn(
        "w-full max-w-md mx-auto p-8 rounded-2xl",
        "bg-white/[0.04] backdrop-blur-[20px]",
        "border border-primary/20",
        "animate-in fade-in slide-in-from-bottom-8 duration-[600ms]",
        "[animation-timing-function:cubic-bezier(0.16,1,0.3,1)]",
        className
      )}
    >
      {children}
    </div>
  )
}
