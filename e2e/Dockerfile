# Docker Hub's node image plus Playwright's own Chromium. (Playwright's
# official image lives on mcr.microsoft.com, which is not on Docker Hub.)
FROM node:22-bookworm-slim
WORKDIR /e2e

COPY package.json package-lock.json ./
RUN npm ci
RUN npx playwright install --with-deps chromium

COPY . .
CMD ["npx", "playwright", "test"]
