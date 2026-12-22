# Veritas Architecture 3.0 — Multi-Stage Production Container Image
# Non-root & OpenShift arbitrary-UID compatible (group 0 writable runtime data dir).

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json bun.lock* ./
RUN npm ci --no-audit --no-fund

COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
ENV PORT=3000

# Install python3 strictly for legacy SQLite persistence bridge during Strangler Fig migration
RUN apk add --no-cache python3 \
  && addgroup -g 10001 -S veritas \
  && adduser -u 10001 -G 0 -S veritas

WORKDIR /app

COPY package.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY server.mjs ./
COPY server ./server
COPY backend ./backend
COPY gateways ./gateways
COPY packages ./packages

RUN mkdir -p /app/backend/data \
  && chgrp -R 0 /app/backend/data \
  && chmod -R g=u /app/backend/data

USER 10001
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
