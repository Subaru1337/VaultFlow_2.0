import { Sidebar } from '@/components/dashboard/sidebar'
import { ToastProvider } from '@/components/toast-provider'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <ToastProvider>
      <div className="min-h-screen bg-background">
        {/* Grid dot pattern background */}
        <div 
          className="fixed inset-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage: `radial-gradient(circle at 1px 1px, white 1px, transparent 0)`,
            backgroundSize: '24px 24px',
          }}
        />
        
        <Sidebar />
        
        <main className="ml-60 min-h-screen">
          {children}
        </main>
      </div>
    </ToastProvider>
  )
}
