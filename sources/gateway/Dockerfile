# Imagen del gateway (Cloud Run). Contexto = raíz del repo, porque el validador
# carga ../../../../oas/openapi.yaml desde sources/gateway/src/middlewares (y el
# esquema GraphQL, ../../../../oas/schema.graphql desde src/graphql): la imagen
# conserva esa estructura (/app/sources/gateway/src y /app/oas/).
#   docker build -f sources/gateway/Dockerfile .

FROM node:26-slim AS deps
WORKDIR /app/sources/gateway
COPY sources/gateway/package.json sources/gateway/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:26-slim
ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app/sources/gateway
COPY --from=deps --chown=node:node /app/sources/gateway/node_modules ./node_modules
COPY --chown=node:node sources/gateway/package.json ./
COPY --chown=node:node sources/gateway/src ./src
COPY --chown=node:node oas/openapi.yaml /app/oas/openapi.yaml
COPY --chown=node:node oas/schema.graphql /app/oas/schema.graphql
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
