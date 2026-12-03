FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY build.mjs ./
COPY worker ./worker
COPY public ./public
COPY demo ./demo
COPY server ./server
RUN npm run build
ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001
USER node
CMD ["npm", "start"]
