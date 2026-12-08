/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Allow the hosted preview origin to load dev assets / HMR.
  allowedDevOrigins: ["*.agent37.app", "*.style.dev"],
};

export default nextConfig;
