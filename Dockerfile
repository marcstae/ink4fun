FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY tools/profile.mjs ./tools/
COPY pb/pb_hooks/profile*.json ./pb/pb_hooks/
RUN ONNXRUNTIME_NODE_INSTALL=skip npm ci --no-audit --no-fund

FROM dependencies AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY next.config.mjs tsconfig.json ./
COPY src ./src
COPY public ./public
COPY models ./models
COPY output ./output
RUN npm run build && test -f .next/standalone/node_modules/ical.js/dist/ical.js && test -f .next/standalone/models/u2netp.onnx \
    && test "$(ls .next/standalone/output/tiere/*.png | wc -l)" -eq 4

FROM node:24-bookworm-slim AS web
RUN apt-get update && apt-get install --no-install-recommends -y fonts-dejavu-core ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 ORT_DISABLE_TELEMETRY=1 HOSTNAME=0.0.0.0 PORT=3240 LOVE_DIR=/run/love
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=dependencies --chown=node:node /app/pb/pb_hooks/profile.json ./pb/pb_hooks/profile.json
USER node
EXPOSE 3240
CMD ["node","server.js"]

FROM node:24-alpine AS ota
WORKDIR /app
COPY --from=dependencies /app/node_modules/jose ./node_modules/jose
COPY --from=dependencies --chown=node:node /app/pb/pb_hooks/profile.json ./pb/pb_hooks/profile.json
COPY deploy/ota.mjs ./deploy/
USER node
EXPOSE 8188
CMD ["node","deploy/ota.mjs"]
