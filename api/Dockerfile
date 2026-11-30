FROM node:20-alpine AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm install
COPY web .
RUN npm run build
FROM node:20-alpine AS build
WORKDIR /app
COPY api/package*.json api/tsconfig.json ./
RUN npm install
COPY api/src ./src
RUN npm run build
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY api/package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=web /web/dist ./public
EXPOSE 4000
CMD ["node", "dist/server.js"]
