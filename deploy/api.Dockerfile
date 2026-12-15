# syntax=docker/dockerfile:1.7
# Build from the repository root:  docker build -f deploy/api.Dockerfile -t bodamanager-api .
FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/api ./apps/api
# Front-end workspaces are not needed to build the API image.
RUN npm ci --workspace @bodamanager/api --include-workspace-root --ignore-scripts \
 && npm run build:packages \
 && npm run db:generate \
 && npm run build -w @bodamanager/api \
 && npm prune --omit=dev --workspace @bodamanager/api --include-workspace-root

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=4000
WORKDIR /repo
RUN apt-get update && apt-get install -y --no-install-recommends openssl tini && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 app
COPY --from=build --chown=app /repo/node_modules ./node_modules
COPY --from=build --chown=app /repo/packages ./packages
COPY --from=build --chown=app /repo/apps/api/dist ./apps/api/dist
COPY --from=build --chown=app /repo/apps/api/package.json ./apps/api/package.json
USER app
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
# Migrations are a separate release step before rolling out: `npm run db:deploy` from a checkout (see deploy/README.md).
CMD ["node", "apps/api/dist/main.js"]
