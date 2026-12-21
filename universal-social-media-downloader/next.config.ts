import type { NextConfig } from "next";

const nextConfig: NextConfig = { outputFileTracingIncludes: { '/api/download': ['./server/*'] } };

export default nextConfig;
