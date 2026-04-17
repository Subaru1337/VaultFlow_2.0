"use client"

import { useState, useEffect } from 'react'
import { DashboardHeader } from '@/components/dashboard/header'
import { authFetch } from '@/lib/api'
import { Activity, ShieldCheck, Share2, Trash2, LogIn, LogOut, Download } from 'lucide-react'

interface LogEntry {
  id: number
  action: string
  details: string
  timestamp: string
}

export default function ActivityPage() {
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchLogs = async () => {
      try {
        const res = await authFetch('/api/flask/logs')
        if (res.ok) {
          const data = await res.json()
          setLogs(data)
        }
      } catch (err) {
        console.error("Failed to fetch logs", err)
      } finally {
        setLoading(false)
      }
    }
    fetchLogs()
  }, [])

  const getActionIcon = (action: string) => {
    if (action.includes("Login")) return <LogIn className="text-emerald-500" size={18} />
    if (action.includes("Logout")) return <LogOut className="text-slate-400" size={18} />
    if (action.includes("Encrypted")) return <ShieldCheck className="text-blue-400" size={18} />
    if (action.includes("Deleted")) return <Trash2 className="text-red-400" size={18} />
    if (action.includes("Share") || action.includes("Link")) return <Share2 className="text-amber-500" size={18} />
    if (action.includes("Downloaded")) return <Download className="text-purple-400" size={18} />
    return <Activity className="text-slate-300" size={18} />
  }

  return (
    <div className="relative h-full min-h-screen">
      <DashboardHeader title="Activity Log" showUpload={false} />
      <div className="p-6 max-w-3xl mx-auto">
        <h2 className="text-xl font-semibold mb-8">Security & Audit Timeline</h2>
        
        {loading ? (
          <div className="animate-pulse space-y-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-16 bg-white/5 rounded-lg w-full"></div>
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-20 bg-white/5 rounded-lg border border-white/5">
            <Activity className="mx-auto h-12 w-12 text-muted-foreground mb-4 opacity-50" />
            <h3 className="text-lg font-medium text-muted-foreground">No recent activity</h3>
          </div>
        ) : (
          <div className="relative space-y-6 before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-[2px] before:bg-gradient-to-b before:from-white/10 before:via-white/10 before:to-transparent pb-10">
            {logs.map((log) => (
              <div key={log.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                {/* Icon marker */}
                <div className="flex items-center justify-center w-10 h-10 rounded-full border border-white/10 bg-[#0A0E14] shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10">
                  {getActionIcon(log.action)}
                </div>
                
                {/* Card */}
                <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] p-4 rounded-lg bg-[#0D1117] border border-white/5 shadow-sm transition-all hover:bg-white/5 hover:border-white/10 hover:-translate-y-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-1">
                    <span className="font-medium text-foreground">{log.action}</span>
                    <time className="text-xs text-muted-foreground font-mono mt-1 sm:mt-0">
                      {new Date(log.timestamp).toLocaleString([], {
                        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                      })}
                    </time>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">{log.details}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
