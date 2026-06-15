FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/control-plane/package.json apps/control-plane/package.json
RUN npm ci --no-fund --no-audit
COPY apps/control-plane apps/control-plane
RUN npm run build
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY infrastructure/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/apps/control-plane/dist /usr/share/nginx/html
EXPOSE 8080
