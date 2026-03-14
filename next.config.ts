/** @type {import('next').NextConfig} */
const nextConfig = {
  // THIS UNLOCKS CPU MULTITHREADING (SharedArrayBuffer)
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin',
          },
          {
            key: 'Cross-Origin-Embedder-Policy',
            value: 'require-corp',
          },
        ],
      },
    ];
  },
};

export default nextConfig; 
// Note: If your file is .js instead of .mjs, use "module.exports = nextConfig;" at the bottom instead.