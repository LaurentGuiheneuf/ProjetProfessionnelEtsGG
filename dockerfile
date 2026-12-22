FROM node:24-bookworm-slim

WORKDIR /app

# Outils nécessaires aux modules natifs
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Installation des dépendances
COPY package*.json ./

RUN npm ci --omit=dev

# Copie du code de l'application
COPY . .

# Configuration
ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

# Démarrage du serveur
CMD ["sh", "-c", "node demarrage-production.js && exec npm start"]