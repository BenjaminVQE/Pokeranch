FROM node:22-alpine
RUN npm i -g pnpm@9.15.4
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @pokeranch/server...
COPY packages/shared packages/shared
COPY apps/server apps/server
WORKDIR /app/apps/server
ENV NODE_ENV=production
EXPOSE 3100
# Apply migrations, then start the API
CMD ["sh", "-c", "pnpm exec tsx src/db/migrate.ts && exec pnpm exec tsx src/index.ts"]
