FROM oven/bun:1

WORKDIR /app

COPY package.json server.js ./
COPY public ./public

RUN mkdir -p /app/data/uploads && chown -R bun:bun /app

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data

USER bun
EXPOSE 3000

CMD ["bun", "server.js"]
