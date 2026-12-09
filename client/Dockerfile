# SahyogCity Frontend — Dockerfile
# Node.js 22 Alpine for building and running the Vite dev server.
# Phase 1: runs Vite dev server.
# Production phases will use a multi-stage build with nginx.

FROM node:22-alpine

WORKDIR /app

# Copy package files for deterministic layer caching
COPY package.json package-lock.json ./

# Install exact locked dependencies (dev deps needed for Vite dev server)
RUN npm ci

# Copy source files
COPY . .

# Expose Vite dev server port
EXPOSE 5173

# Start Vite dev server bound to all interfaces so Docker port mapping works
CMD ["npm", "run", "dev"]
