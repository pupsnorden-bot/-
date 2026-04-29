FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
COPY tsconfig.json ./
COPY prisma.config.ts ./
COPY prisma ./prisma/
COPY frontend/package*.json ./frontend/

RUN npm ci
RUN npm --prefix frontend ci

COPY src ./src
COPY frontend ./frontend

RUN npm run build

EXPOSE 3000

CMD ["npm", "run", "start:railway"]
