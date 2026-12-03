#!/bin/bash
# Builds the web client and packages it as the image plane-frontend:graph.
# Then point the "web" service of the Plane compose file at that image and restart it.
set -euo pipefail
cd "$(dirname "$0")"
pnpm install --frozen-lockfile
VITE_API_BASE_URL="" VITE_ADMIN_BASE_URL="" VITE_ADMIN_BASE_PATH="/god-mode" \
VITE_LIVE_BASE_URL="" VITE_LIVE_BASE_PATH="/live" \
VITE_SPACE_BASE_URL="" VITE_SPACE_BASE_PATH="/spaces" VITE_WEB_BASE_URL="" \
  pnpm turbo run build --filter=web
docker build -f Dockerfile.graph -t plane-frontend:graph apps/web/build/client
