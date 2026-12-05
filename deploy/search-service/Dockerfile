FROM node:22-alpine
WORKDIR /service
COPY deploy/search-service/index.js ./index.js
COPY data/products.json ./data/products.json
EXPOSE 3100
CMD ["node", "index.js"]
