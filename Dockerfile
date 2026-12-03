# ストレスチェック クラウド — 本番コンテナ（AWS ECS Fargate / App Runner 等）
#   docker build -t stresscheck .
#   docker run -p 3000:3000 --env-file .env.production stresscheck
# 起動前に DB マイグレーション: docker run --rm --env-file .env.production stresscheck npx prisma migrate deploy

FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=optional --ignore-scripts && npx prisma generate

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
RUN npx next build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 \
    PDF_RENDERER=chrome CHROME_PATH=/usr/bin/chromium TZ=Asia/Tokyo
# 結果 PDF のサーバー生成用（Chromium + 日本語フォント）
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates chromium fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/* && groupadd -r app && useradd -r -g app -m app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/node_modules/prisma ./node_modules/prisma
COPY --from=build --chown=app:app /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=build --chown=app:app /app/node_modules/.prisma ./node_modules/.prisma
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
