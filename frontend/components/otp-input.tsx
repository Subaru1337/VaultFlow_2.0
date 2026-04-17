"use client"

import { useRef, useState, type KeyboardEvent, type ClipboardEvent } from 'react'
import { cn } from '@/lib/utils'

interface OTPInputProps {
  length?: number
  onComplete: (otp: string) => void
  error?: boolean
}

export function OTPInput({ length = 6, onComplete, error }: OTPInputProps) {
  const [values, setValues] = useState<string[]>(Array(length).fill(''))
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])

  const focusInput = (index: number) => {
    if (index >= 0 && index < length) {
      inputRefs.current[index]?.focus()
    }
  }

  const handleChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return

    const newValues = [...values]
    newValues[index] = value.slice(-1)
    setValues(newValues)

    if (value && index < length - 1) {
      focusInput(index + 1)
    }

    const otp = newValues.join('')
    if (otp.length === length && newValues.every(v => v !== '')) {
      onComplete(otp)
    }
  }

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !values[index] && index > 0) {
      focusInput(index - 1)
    } else if (e.key === 'ArrowLeft' && index > 0) {
      focusInput(index - 1)
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      focusInput(index + 1)
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length)
    if (pastedData) {
      const newValues = [...values]
      pastedData.split('').forEach((char, i) => {
        newValues[i] = char
      })
      setValues(newValues)
      focusInput(Math.min(pastedData.length, length - 1))
      if (pastedData.length === length) {
        onComplete(pastedData)
      }
    }
  }

  return (
    <div className="flex gap-3 justify-center">
      {values.map((value, index) => (
        <input
          key={index}
          ref={el => { inputRefs.current[index] = el }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={value}
          onChange={e => handleChange(index, e.target.value)}
          onKeyDown={e => handleKeyDown(index, e)}
          onPaste={handlePaste}
          className={cn(
            "w-12 h-14 text-center text-2xl font-mono rounded-lg",
            "bg-[#0D1117] border transition-all duration-200",
            "focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none",
            error 
              ? "border-destructive ring-2 ring-destructive/30" 
              : "border-white/10"
          )}
        />
      ))}
    </div>
  )
}
