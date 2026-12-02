# Official Node images support linux/arm64 (Raspberry Pi 5) and linux/amd64.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node server.mjs ./
COPY --chown=node:node bot ./bot
COPY --chown=node:node lib ./lib
USER node
ENV NODE_ENV=production
CMD ["node", "server.mjs"]
