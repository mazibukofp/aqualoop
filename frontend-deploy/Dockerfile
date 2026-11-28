
FROM node:22-slim

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev

COPY server.mjs ./
COPY dist ./dist

# Validate exported frontend assets
RUN test -f dist/index.html
RUN test -d dist/_expo/static/js/web
RUN find dist/_expo/static/js/web -type f -name "*.js" -exec node --check {} \;

ENV NODE_ENV=production

EXPOSE 8080

USER node

CMD ["node", "server.mjs"]
