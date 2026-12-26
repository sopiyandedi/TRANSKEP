FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fontconfig \
    fonts-dejavu-core \
    fonts-liberation \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi \
  && mkdir -p /app/fonts /app/assets /tmp/apel-assets \
  && chown -R node:node /app /tmp/apel-assets

COPY --chown=node:node server.js ./

ENV NODE_ENV=production
ENV PORT=3000
ENV ASSET_BASE_URL=https://sso.pa-indramayu.go.id/img
ENV ALLOWED_ASSET_HOSTS=sso.pa-indramayu.go.id
EXPOSE 3000

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
