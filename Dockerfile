# Production image: docker build -t jms-crm . && docker run -p 3000:3000 --env-file .env jms-crm
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3000
# Apply DB migrations, then start
CMD ["sh", "-c", "npx tsx scripts/migrate.ts && npx next start -p 3000"]
