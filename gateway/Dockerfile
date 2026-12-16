# Imagen del gateway (Cloud Run). Contexto = raíz del repo, porque el validador
# carga ../../../api/openapi.yaml desde gateway/src: la imagen conserva esa
# estructura (/app/gateway/src y /app/api/openapi.yaml).
#   docker build -f gateway/Dockerfile .

FROM node:26-slim AS deps
WORKDIR /app/gateway
COPY gateway/package.json gateway/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:26-slim
ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app/gateway
COPY --from=deps --chown=node:node /app/gateway/node_modules ./node_modules
COPY --chown=node:node gateway/package.json ./
COPY --chown=node:node gateway/src ./src
COPY --chown=node:node api/openapi.yaml /app/api/openapi.yaml
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
