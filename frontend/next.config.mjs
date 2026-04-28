/** @type {import('next').NextConfig} */
const BACKEND = process.env.BACKEND_URL || 'http://127.0.0.1:5001'
console.log(`[next.config] BACKEND_URL resolved to: ${BACKEND}`)

const nextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: '/api/flask/:path*',
        destination: `${BACKEND}/:path*`,
      },
    ]
  },
}

export default nextConfig
