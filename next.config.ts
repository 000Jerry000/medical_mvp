import type { NextConfig } from "next";

// 全ページがログインユーザー依存・要配慮個人情報を扱うため、Cache Components は使用せず
// すべてリクエスト時レンダリングとする（共有キャッシュに個人データが載ることを避ける）。
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cache-Control", value: "no-store" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // コンテナ（ECS Fargate 等）用: Dockerfile のビルドでは NEXT_OUTPUT=standalone を指定し、
  // .next/standalone に最小構成のサーバーを出力する（ローカル・Vercel では通常のビルド）
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  serverExternalPackages: ["@prisma/client", "bcryptjs", "puppeteer-core", "@aws-sdk/client-sesv2"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
