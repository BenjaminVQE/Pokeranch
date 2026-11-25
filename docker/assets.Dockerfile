# The asset job of the production stack: fills the `assets` volume (see docker-compose.prod.yml)
FROM node:22-bookworm-slim
RUN npm i -g pnpm@9.15.4
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --ignore-scripts && pnpm rebuild sharp esbuild
COPY packages/shared packages/shared
COPY scripts scripts
# What is made for the project (UI renders, intro, cinematics, Alola badges) travels with the image, the rest is downloaded
# (the folders that travel are listed in .dockerignore)
COPY apps/client/public/assets /custom-assets
CMD ["sh", "-c", "mkdir -p apps/client/public/assets && cp -a /custom-assets/. apps/client/public/assets/ && pnpm assets:fetch && pnpm assets:spritesheets"]
