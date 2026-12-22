FROM node:22-bookworm-slim

WORKDIR /app
COPY package*.json ./
RUN npm ci --legacy-peer-deps
ARG AUTH_INTERNAL_URL=http://host.docker.internal:8080
ARG MAPS_INTERNAL_URL=http://host.docker.internal:8081
ARG ASSETS_INTERNAL_URL=http://host.docker.internal:8082
ARG SEARCH_INTERNAL_URL=http://host.docker.internal:8083
ARG PUPPYLOVE_INTERNAL_URL=http://host.docker.internal:8084
ARG NEXT_PUBLIC_RECAPTCHA_SITE_KEY
ARG NEXT_PUBLIC_MAPS_ENABLED=true
ARG NEXT_PUBLIC_NOTICEBOARD_ENABLED=true
ARG NEXT_PUBLIC_LOCATION_ENABLED=true
COPY . .
EXPOSE 3000
RUN npm run build
CMD ["npm", "start"]
