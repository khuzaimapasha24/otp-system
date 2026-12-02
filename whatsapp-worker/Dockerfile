FROM node:22-alpine

WORKDIR /app

# Install git/ca-certificates needed by some dependencies
RUN apk add --no-cache ca-certificates

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# Compatible with Render (PORT env) and Hugging Face Spaces (7860)
ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860

CMD ["npm", "start"]
