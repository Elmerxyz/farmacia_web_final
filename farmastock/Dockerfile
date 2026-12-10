# ---------- Etapa 1: Build (compila Angular para producción) ----------
FROM node:20-alpine AS build
WORKDIR /app

# Primero solo los package*.json para aprovechar la caché de capas de Docker
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build -- --configuration=production

# ---------- Etapa 2: Servidor web (Nginx ligero) ----------
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/farmastock/browser /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
