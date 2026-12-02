FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

COPY . .
ENV PORT=8080
EXPOSE 8080
CMD ["node", "socket/server.js"]
