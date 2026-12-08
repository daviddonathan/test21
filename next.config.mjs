/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Self-contained server output for the Docker image (see Dockerfile).
  output: "standalone",
  // Allow the hosted preview origin to load dev assets / HMR.
  allowedDevOrigins: ["*.agent37.app", "*.style.dev"],
};

export default nextConfig;
