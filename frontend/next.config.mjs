/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: '/api/flask/:path*',
        destination: 'http://127.0.0.1:5001/:path*',
      },
    ]
  },
}

export default nextConfig
