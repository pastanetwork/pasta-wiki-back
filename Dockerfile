FROM node:22-slim

LABEL app=pasta-wiki-manager

WORKDIR /express
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

USER node
EXPOSE 3001
CMD ["node", "server.js"]