/** @type {import('next').NextConfig} */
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
        destination: `${process.env.BACKEND_URL || 'http://127.0.0.1:5001'}/:path*`,
      },
    ]
  },
}

export default nextConfig
