/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  serverExternalPackages: ['@flagsmith/nodejs', 'pg'],
  poweredByHeader: false,
  devIndicators: false,
};
