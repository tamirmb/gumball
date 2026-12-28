FROM node:24.24.0-slim AS base
RUN npm install --global pnpm@12.23.0
WORKDIR /app
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/collector/package.json packages/collector/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY packages packages
COPY apps/web apps/web
# The site takes its styles from here.
COPY design design
RUN pnpm --filter @tokencount/web build
# Served by the site itself, so people can install the collector without a package registry.
RUN pnpm --filter @tokencount/collector build \
  && pnpm --filter @tokencount/collector pack --out /app/apps/web/dist/collector.tgz

FROM base
RUN pnpm install --frozen-lockfile --prod --filter "@tokencount/server..."
COPY packages/shared packages/shared
COPY apps/server/src apps/server/src
COPY apps/server/migrations apps/server/migrations
COPY --from=build /app/apps/web/dist /app/site
# The volume takes its owner from this folder.
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/data/tokencount.db SITE_DIRECTORY=/app/site
WORKDIR /app/apps/server
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=1s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then((response) => process.exit(response.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "src/main.ts"]
