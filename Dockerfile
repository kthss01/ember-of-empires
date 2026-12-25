# 멀티 서버의 그림. 방법은 docs/21-rented-server.md
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY server ./server
COPY src ./src
RUN node server/build.mjs

FROM node:26-slim
WORKDIR /app
COPY --from=build /app/dist-server ./
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# ALLOW_ORIGINS를 주지 않으면 까닭을 적고 켜지지 않는다.
CMD ["node", "main.mjs"]
