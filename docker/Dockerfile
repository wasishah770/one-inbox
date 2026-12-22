# One image with the built project, for running everything locally with Docker Compose.
# Not used in production, which runs on Vercel.
FROM node:26.15.1-bookworm-slim

# Prisma's migration tool needs OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global pnpm@12.30.1

ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# Packages first, so that a change in the code does not download them again.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile

COPY . .
# The web app stores the address of the API while it is built.
RUN API_ORIGIN=http://api:3001 pnpm build

RUN mkdir -p /data/uploads && chown -R node:node /data apps/web/.next
USER node
