import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co"
      },
      {
        protocol: "https",
        hostname: "api.tuitionlist.co.uk",
        pathname: "/storage/v1/object/public/profile-photos/**"
      }
    ]
  }
};

export default nextConfig;
