FROM node:20
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src/ ./src/
RUN mkdir -p data uploads
EXPOSE 3001
CMD ["node", "src/index.js"]
