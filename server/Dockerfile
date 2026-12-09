# SahyogCity Backend — Dockerfile
# Node.js 22 LTS (Alpine for smaller image size)

FROM node:22-alpine

# Set working directory
WORKDIR /app

# Install curl (needed for Docker healthcheck)
RUN apk add --no-cache curl

# Copy package files first for deterministic layer caching
COPY package.json package-lock.json ./

# Install exact locked production dependencies only
RUN npm ci --omit=dev

# Copy source code
COPY src/ ./src/

# Expose the application port
EXPOSE 3000

# Health check (Docker will also query this)
HEALTHCHECK --interval=15s --timeout=5s --retries=5 --start-period=30s \
  CMD curl -f http://localhost:3000/health || exit 1

# Start the server
CMD ["node", "src/index.js"]
