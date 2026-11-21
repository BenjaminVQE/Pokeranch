FROM node:22-alpine AS build
RUN npm i -g pnpm@9.15.4
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/client/package.json apps/client/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @pokeranch/client...
COPY packages/shared packages/shared
COPY apps/client apps/client
RUN pnpm --filter @pokeranch/client build

FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/client/dist /usr/share/nginx/html
# Pokémon assets are generated on the host (pnpm assets:fetch) and mounted at /usr/share/nginx/html/assets
