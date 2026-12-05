FROM node:22-alpine
WORKDIR /service
COPY package*.json ./
RUN npm install --omit=dev
COPY index.js ./
EXPOSE 3200
CMD ["node", "index.js"]
