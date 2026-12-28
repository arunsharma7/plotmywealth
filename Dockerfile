# 1. Build the web app (runs on the build machine's own architecture)
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2. Download PocketBase for the target architecture and verify its checksum
FROM --platform=$BUILDPLATFORM alpine:3.22 AS pocketbase
ARG TARGETARCH
ARG PB_VERSION=0.39.4
ARG PB_SHA256_amd64=06a3ec70205b3eaf8343e226ab74c132013f7b1e9102e898dbca034bdd622d62
ARG PB_SHA256_arm64=a03f3771e487174140e2360e3b7d0500618380cd3e338e4dc012f356ba5db5cf
RUN set -eu; \
    case "$TARGETARCH" in \
      amd64) sum="$PB_SHA256_amd64" ;; \
      arm64) sum="$PB_SHA256_arm64" ;; \
      *) echo "Unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    wget -q -O /tmp/pb.zip "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip"; \
    echo "$sum  /tmp/pb.zip" | sha256sum -c -; \
    unzip -q /tmp/pb.zip pocketbase -d /out

# 3. One process on one port: PocketBase serves the web app, the API and the admin dashboard
FROM alpine:3.22
LABEL org.opencontainers.image.title="Plot My Wealth" \
      org.opencontainers.image.description="Self-hosted personal finance and retirement projection workbench" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
RUN apk add --no-cache su-exec
COPY --from=pocketbase /out/pocketbase /usr/local/bin/pocketbase
COPY --from=web /app/dist /app/public
COPY pb_migrations /app/pb_migrations
COPY pb_hooks /app/pb_hooks
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/entrypoint.sh
ENV PUID=99 PGID=100
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/api/health || exit 1
ENTRYPOINT ["entrypoint.sh"]
