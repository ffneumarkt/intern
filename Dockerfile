# Frontend: Vite builds into ../backend/ui/dist.
FROM node:26-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN mkdir -p ../backend/ui/dist && npm run build

# Backend: single static binary with the frontend embedded.
FROM golang:1.27-alpine AS backend
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY --from=web /src/backend/ui/dist ./ui/dist
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /intern ./cmd/intern
# The data directory, made here because the final image has no shell.
RUN mkdir /pb_data

# Runs as the image's nonroot user (uid and gid 65532), not as root. A bind-mounted data directory has to
# belong to that user (see deploy/README.md).
FROM gcr.io/distroless/static:nonroot
LABEL org.opencontainers.image.source=https://github.com/ffneumarkt/intern
COPY --from=backend /intern /intern
# Owned by the app's user, so a fresh named volume is writable.
COPY --from=backend --chown=65532:65532 /pb_data /pb_data
# The commit the image was built from, served at /version.
ARG GIT_COMMIT=unknown
ENV GIT_COMMIT=$GIT_COMMIT
VOLUME /pb_data
EXPOSE 8090
ENTRYPOINT ["/intern"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb_data"]
