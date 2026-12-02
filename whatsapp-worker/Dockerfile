FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache ca-certificates

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src

# Allow non-root execution (Hugging Face Spaces runs containers as UID 1000)
RUN chmod -R 777 /app

ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860

CMD ["npm", "start"]
