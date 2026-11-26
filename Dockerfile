# FlagLedger: Next.js standalone server + the idempotent Flagsmith bootstrap.
# WORKDIR is /srv, not /app: Next 15 mis-maps routes when the project root is /app and a route folder is also named app.
FROM node:24-alpine AS deps
WORKDIR /srv
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /srv
COPY --from=deps /srv/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine
WORKDIR /srv
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 FLAGLEDGER_STATE_DIR=/data
COPY --from=build --chown=node:node /srv/.next/standalone ./
COPY --from=build --chown=node:node /srv/.next/static ./.next/static
COPY --chown=node:node scripts/bootstrap.ts scripts/example-app.ts ./scripts/
COPY --chown=node:node lib/scenario.ts ./lib/scenario.ts
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
# Bootstrap is idempotent: first boot creates the admin/org/project/flag/experiment, later boots reuse them.
CMD ["sh", "-c", "node scripts/bootstrap.ts && exec node server.js"]
