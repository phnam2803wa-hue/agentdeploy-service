FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY . .
ENV NODE_ENV=production
# Host provides PORT and all INFLOW_/NETLIFY_/MPP_ secrets as env vars.
EXPOSE 3000
CMD ["node", "server.js"]
