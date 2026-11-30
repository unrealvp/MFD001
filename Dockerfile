FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_E3DS_IFRAME_URL
ARG VITE_NATIVE_IFRAME_URL
ARG USE_E3DS_WEBSDK=true
ENV VITE_E3DS_IFRAME_URL=$VITE_E3DS_IFRAME_URL
ENV VITE_NATIVE_IFRAME_URL=$VITE_NATIVE_IFRAME_URL
RUN if [ "$USE_E3DS_WEBSDK" = "true" ] && [ -z "$VITE_E3DS_IFRAME_URL" ]; then \
      echo "ERROR: falta VITE_E3DS_IFRAME_URL (usa --build-arg o docker compose con .env)" >&2; exit 1; \
    fi; \
    if [ "$USE_E3DS_WEBSDK" != "true" ] && [ -z "$VITE_NATIVE_IFRAME_URL" ]; then \
      echo "ERROR: falta VITE_NATIVE_IFRAME_URL (usa --build-arg o docker compose con .env)" >&2; exit 1; \
    fi
RUN echo "export const USE_E3DS_WEBSDK = ${USE_E3DS_WEBSDK};" > websdkBool.ts
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html/mfd001
EXPOSE 80
