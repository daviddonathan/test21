# OpenChat — Next.js standalone server image.
# Runs on Render (render.yaml), any Docker host, or locally:
#   docker build -t openchat .
#   docker run -p 3000:3000 -e OPENAI_API_KEY=sk-... openchat

FROM node:22-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
# Only the runtime dependencies are needed to build; dev tools (Electron, Wrangler,
# electron-builder) are skipped, along with their install scripts.
RUN npm ci --omit=dev --ignore-scripts

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The standalone output includes only the server and the modules it traces.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3000
CMD ["node", "server.js"]
