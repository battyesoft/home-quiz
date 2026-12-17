FROM node:20-slim
WORKDIR /app
# Install build tools for better-sqlite3 native compilation (Debian-slim)
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --omit=dev
COPY src/ ./src/
RUN mkdir -p data uploads
EXPOSE 3001
CMD ["node", "src/index.js"]
