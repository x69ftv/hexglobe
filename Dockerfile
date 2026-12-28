FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 3001

ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=200"

CMD ["npm", "start"]
