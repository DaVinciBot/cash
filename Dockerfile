# syntax=docker/dockerfile:1

FROM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN npm install -g corepack@0.37.0 && corepack enable

WORKDIR /app

FROM base AS deps

ENV PLAYWRIGHT_BROWSERS_PATH=/app/.playwright

COPY package.json pnpm-lock.yaml .npmrc pnpm-workspace.yaml ./

RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    --mount=type=secret,id=npm_token,env=NPM_TOKEN \
    pnpm install --frozen-lockfile --prod \
    && node node_modules/playwright/cli.js install chromium-headless-shell \
    && rm -rf /app/.playwright/ffmpeg-*

FROM base AS build

COPY package.json pnpm-lock.yaml .npmrc pnpm-workspace.yaml ./

RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    --mount=type=secret,id=npm_token,env=NPM_TOKEN \
    pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

FROM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS runner

ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/app/.playwright

WORKDIR /app

COPY --chown=node:node package.json ./
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/.playwright ./.playwright

# Correctifs de sécurité de la base Debian : l'image node officielle traîne
# util-linux et consorts en version vulnérable.
#
# Mise à jour ciblée plutôt qu'`apt-get upgrade` global : patcher un paquet
# depuis une couche dérivée y recopie l'original hérité de la couche de base,
# que dive compte en octets gaspillés. L'upgrade global en dupliquait 93 Mo —
# libc6, tzdata et perl-base en tête — alors que libc6 et tzdata, les deux plus
# gros, n'ont aucune CVE corrigée. Cette liste est exactement ce que trivy
# signale en HIGH/CRITICAL avec un correctif disponible : l'étendre quand le
# scan d'image en signale un nouveau, et retirer ce que la base finit par
# embarquer d'elle-même.
#
# DL3008 : pas de version épinglée, le but est justement de prendre le dernier
# correctif publié ; un pin le figerait et casserait dès que Debian retire la
# version du miroir.
# hadolint ignore=DL3008
RUN apt-get update \
    && apt-get install -y --no-install-recommends --only-upgrade \
        perl-base \
        libssl3t64 \
        openssl-provider-legacy \
        libsqlite3-0 \
        libpcre2-8-0 \
        gzip \
        util-linux \
        mount \
        login \
        bsdutils \
        libuuid1 \
        libblkid1 \
        libmount1 \
        libsmartcols1 \
        liblastlog2-2 \
    && node node_modules/playwright/cli.js install-deps chromium-headless-shell \
    && apt-get purge -y --auto-remove \
        xvfb \
        libgl1-mesa-dri \
        fonts-wqy-zenhei \
        fonts-ipafont-gothic \
        fonts-unifont \
        fonts-tlwg-loma-otf \
    && rm -rf \
        /usr/local/lib/node_modules/npm \
        /usr/local/lib/node_modules/corepack \
        /usr/local/bin/npm \
        /usr/local/bin/npx \
        /usr/local/bin/corepack \
        /var/lib/apt/lists/*

COPY --from=build --chown=node:node /app/build ./build

# Utilisateur node : non privilégié fourni par l'image officielle.
USER 1000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/admin/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "build"]
