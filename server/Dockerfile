# 빌드 위치는 프로젝트 맨 위 폴더예요:  docker build -f server/Dockerfile -t ropeclimb .
FROM node:20-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json* ./
RUN npm install --omit=dev
COPY server/index.js ./
COPY www ./public
ENV PORT=9000
EXPOSE 9000
CMD ["node", "index.js"]
