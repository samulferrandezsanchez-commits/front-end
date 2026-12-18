FROM node:22-bookworm-slim
WORKDIR /app
COPY index.html server.js ./
COPY public/ ./public/
USER node
EXPOSE 8000
CMD ["node", "server.js"]
