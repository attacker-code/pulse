FROM node:24-slim AS build
WORKDIR /app
ARG VITE_RPC_URL=https://api.devnet.solana.com
ENV VITE_RPC_URL=$VITE_RPC_URL
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/shared ./shared
COPY --from=build /app/package.json ./
EXPOSE 8787
CMD ["npx", "tsx", "server/index.ts"]
