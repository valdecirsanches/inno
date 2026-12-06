# Inno (Node.js). Construído e ligado pelo docker-compose.yml desta pasta; atualize com ./atualiza.sh
FROM node:22-bookworm-slim

# fuso de São Paulo: as horas gravadas (agenda, chegada, entradas e saídas) são as locais
ENV NODE_ENV=production TZ=America/Sao_Paulo
RUN apt-get update \
 && apt-get install -y --no-install-recommends tzdata ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# só as dependências de produção (o better-sqlite3 é só dos testes)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .

# a porta vem do .env (PORTA); com network_mode: host ela é a do próprio servidor
CMD ["node", "server/index.js"]
