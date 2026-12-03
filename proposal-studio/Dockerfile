FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY build.mjs ./
COPY src/ src/
COPY viewer/ viewer/
COPY examples/ examples/
COPY web/ web/
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV HOST=0.0.0.0 PORT=3460 NODE_ENV=production
COPY --from=build --chown=node:node /app/dist /app/dist
COPY --chown=node:node serve.mjs ./
USER node
EXPOSE 3460
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:3460/').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","serve.mjs"]
