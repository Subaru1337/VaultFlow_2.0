import { ParticleMesh } from '@/components/particle-mesh'
import { Navbar } from '@/components/navbar'
import { Hero } from '@/components/hero'
import { TrustMetrics } from '@/components/trust-metrics'
import { FeatureCards } from '@/components/feature-cards'
import { ZeroKnowledgeExplainer } from '@/components/zero-knowledge-explainer'
import { EphemeralLinkDemo } from '@/components/ephemeral-link-demo'
import { CTASection } from '@/components/cta-section'
import { Footer } from '@/components/footer'

export default function VaultFlowPage() {
  return (
    <main className="relative min-h-screen bg-background overflow-x-hidden">
      {/* Particle Mesh Background */}
      <ParticleMesh />
      
      {/* Navigation */}
      <Navbar />
      
      {/* Hero Section */}
      <Hero />
      
      {/* Trust Metrics Bar */}
      <TrustMetrics />
      
      {/* Features Section */}
      <section id="features">
        <FeatureCards />
      </section>
      
      {/* Zero Knowledge Explainer */}
      <section id="security">
        <ZeroKnowledgeExplainer />
      </section>
      
      {/* Ephemeral Link Demo */}
      <EphemeralLinkDemo />
      
      {/* Final CTA */}
      <CTASection />
      
      {/* Footer */}
      <Footer />
    </main>
  )
}
