FROM node:24-alpine AS bau
WORKDIR /bau
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /rezepte
COPY server/server.mjs ./
COPY --from=bau /bau/dist ./app
ENV APP_DIR=/rezepte/app DATA_DIR=/daten
EXPOSE 8080
CMD ["node", "server.mjs"]
