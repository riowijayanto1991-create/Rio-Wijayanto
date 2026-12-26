FROM node:20-slim

WORKDIR /app

# Install dependencies (including devDependencies needed for vite + esbuild build)
COPY package.json ./
RUN npm install --include=dev

# Copy application source and configuration
COPY . .

# Build production frontend (dist/) and bundled backend (dist/server.cjs)
RUN npm run build

# Remove devDependencies after build to keep image lean
RUN npm prune --omit=dev

# Ensure runtime data directories exist and are writable by non-root user (UID 1000)
RUN mkdir -p /app/data /app/data/wbwhi && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV PORT=7860

EXPOSE 7860

CMD ["npm", "run", "start"]
