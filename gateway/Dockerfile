FROM node:20-alpine AS b
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm install
COPY src ./src
RUN npm run build
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=b /app/dist ./dist
COPY routes.json .
EXPOSE 3000
CMD ["node", "dist/server.js"]
