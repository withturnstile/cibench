FROM node:22.16.0-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client.mjs projects.mjs seed.mjs server.mjs ./
COPY public/index.html public/index.html
RUN npm run build
CMD ["sh", "-c", "npm run seed && node server.mjs"]
