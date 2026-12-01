FROM node:24-alpine AS frontend
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM golang:1.26-alpine AS backend
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ .
RUN CGO_ENABLED=0 go build -trimpath -o /homescore ./cmd/homescore

FROM alpine:3.23
RUN install -d -m 700 -o 65532 -g 65532 /data
COPY --from=backend /homescore /usr/local/bin/homescore
COPY --from=frontend /src/dist/ /app/
ENV HOMESCORE_WEB_DIR=/app
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["homescore"]
