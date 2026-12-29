# =========================
# Build Stage
# =========================
FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./

# استفاده از میرور npm ایران
RUN npm config set registry https://package-mirror.liara.ir/repository/npm/ \
    && npm install

COPY . .

RUN npm run build
RUN npm prune --omit=dev --ignore-scripts --offline --no-audit --no-fund

# =========================
# Production Stage
# =========================
FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

# اگر داری
# COPY --from=builder /app/uploads ./uploads
# COPY --from=builder /app/public ./public

EXPOSE 3000

CMD ["npm", "start"]