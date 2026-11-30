# Saathi: one container, Next.js standalone server on port 3000.
# Builds and starts with no API keys; keys are read from the environment at request time.
# Debian slim (not Alpine): the simulation library's local search model runs on
# onnxruntime, whose native binaries need glibc.
#
# Cross-platform: the app is compiled on the build machine's own platform (fast, and
# Next.js's native compiler does not run under emulation), then the final image gets
# the native runtime packages for the target platform (e.g. linux/amd64 for Cloudflare
# Containers built on an ARM Mac). On a single platform this is a normal build.

# Native packages for the target platform (installing them needs no compiler).
FROM node:22-bookworm-slim AS target-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --omit=dev

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The commit shown in the page corner (optional): --build-arg SAATHI_COMMIT=$(git rev-parse --short HEAD)
ARG SAATHI_COMMIT=""
ENV SAATHI_COMMIT=$SAATHI_COMMIT
RUN npm run build
# The library's search model (all-MiniLM-L6-v2, 8-bit, ~23 MB) is built into the image,
# so nothing is downloaded at run time. If the download fails the build still succeeds
# and the library falls back to key-word search.
RUN mkdir -p /app/models && (node -e "import('@huggingface/transformers').then(async (t) => { t.env.cacheDir = '/app/models'; const f = await t.pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { dtype: 'q8' }); const o = await f('test', { pooling: 'mean', normalize: true }); console.log('search model ready', o.dims); })" || echo "search model not downloaded: key-word search only")

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/app/data \
    EMBED_CACHE_DIR=/app/models \
    EMBED_OFFLINE=1
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/voices.json ./voices.json
COPY --from=build --chown=node:node /app/models ./models
# Native runtime packages built for this image's platform (the ONNX runtime is not
# copied by Next.js; sharp's binary must match the platform).
COPY --from=target-deps --chown=node:node /app/node_modules/onnxruntime-node ./node_modules/onnxruntime-node
COPY --from=target-deps --chown=node:node /app/node_modules/onnxruntime-common ./node_modules/onnxruntime-common
COPY --from=target-deps --chown=node:node /app/node_modules/@img ./node_modules/@img
COPY --from=target-deps --chown=node:node /app/node_modules/sharp ./node_modules/sharp
RUN rm -rf node_modules/onnxruntime-node/bin/napi-v*/darwin node_modules/onnxruntime-node/bin/napi-v*/win32 \
 && mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
