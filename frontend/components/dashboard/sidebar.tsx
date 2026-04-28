"use client"

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, useEffect } from 'react'
import { Folder, Users, Clock, Settings, Lock } from 'lucide-react'
import { VaultLogo } from '@/components/vault-logo'
import { cn } from '@/lib/utils'
import { authFetch } from '@/lib/api'
import { clearPrivateKeyCache } from '@/lib/crypto'

const navItems = [
  { href: '/dashboard', label: 'My Vault', icon: Folder },
  { href: '/dashboard/activity', label: 'Activity Log', icon: Clock },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings, disabled: true },
]

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()

  const handleLogout = async () => {
    try {
      await authFetch('/api/flask/api/logout', { method: 'POST' });
    } catch (e) {
      console.error(e);
    } finally {
      sessionStorage.clear();
      clearPrivateKeyCache();
      router.push('/');
    }
  }

  const [userEmail, setUserEmail] = useState('user@example.com')

  useEffect(() => {
    const storedEmail = sessionStorage.getItem('userEmail')
    if (storedEmail) setUserEmail(storedEmail)
  }, [])
  
  const initials = userEmail
    .split('@')[0]
    .slice(0, 2)
    .toUpperCase()

  return (
    <aside className="fixed left-0 top-0 h-full w-60 bg-[#0A0E14] border-r border-white/5 flex flex-col z-40">
      {/* Logo */}
      <div className="p-6">
        <VaultLogo showGlow />
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3">
        {navItems.map(item => {
          const Icon = item.icon
          const isActive = pathname === item.href
          
          return (
            <Link
              key={item.href}
              href={item.disabled ? '#' : item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg mb-1 transition-all duration-200",
                isActive 
                  ? "bg-primary/10 text-primary" 
                  : "text-muted-foreground hover:text-foreground hover:bg-white/5",
                item.disabled && "opacity-50 cursor-not-allowed"
              )}
              onClick={e => item.disabled && e.preventDefault()}
            >
              <Icon size={18} />
              <span className="text-sm">{item.label}</span>
              {item.disabled && (
                <span className="ml-auto text-xs opacity-50">Soon</span>
              )}
            </Link>
          )
        })}
      </nav>

      {/* User section */}
      <div className="p-4 border-t border-white/5">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-primary/20 text-primary flex items-center justify-center text-xs font-mono">
            {initials}
          </div>
          <span className="text-sm text-muted-foreground truncate flex-1">
            {userEmail}
          </span>
        </div>
        <button 
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive/20 transition-colors text-sm"
        >
          <Lock size={14} />
          Lock Vault
        </button>
      </div>
    </aside>
  )
}
