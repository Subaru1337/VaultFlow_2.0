"use client"

import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface AuthButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'violet' | 'amber'
  loading?: boolean
}

export const AuthButton = forwardRef<HTMLButtonElement, AuthButtonProps>(
  ({ variant = 'primary', loading, children, className, disabled, ...props }, ref) => {
    const variants = {
      primary: "bg-primary text-primary-foreground hover:shadow-[0_0_20px_rgba(0,229,204,0.3)]",
      secondary: "bg-white/10 text-foreground hover:bg-white/15",
      violet: "bg-secondary text-secondary-foreground hover:shadow-[0_0_20px_rgba(139,92,246,0.3)]",
      amber: "bg-amber-500 text-black hover:shadow-[0_0_20px_rgba(245,158,11,0.3)]",
    }

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "w-full py-3 px-6 rounded-lg font-medium transition-all duration-200",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "flex items-center justify-center gap-2",
          variants[variant],
          className
        )}
        {...props}
      >
        {loading && <Loader2 size={18} className="animate-spin" />}
        {children}
      </button>
    )
  }
)

AuthButton.displayName = 'AuthButton'
