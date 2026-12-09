/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  // هدر X-Powered-By: Next.js لازم نیست
  poweredByHeader: false,
};

module.exports = nextConfig;
