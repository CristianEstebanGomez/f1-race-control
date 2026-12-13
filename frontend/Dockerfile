# Angular emits platform-independent static files. Avoid running Node under QEMU.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/f1-race-control-ui/browser /usr/share/nginx/html
EXPOSE 80
