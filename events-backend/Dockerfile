# Build
FROM rust:1-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY migrations ./migrations
COPY src ./src
RUN cargo build --release --locked

# Run
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home /app api \
 && mkdir -p /app/uploads && chown api /app/uploads
WORKDIR /app
COPY --from=build /app/target/release/vtable-events-api /usr/local/bin/vtable-events-api
USER api
ENV BIND_ADDR=0.0.0.0:8080 UPLOAD_DIR=/app/uploads
EXPOSE 8080
VOLUME ["/app/uploads"]
CMD ["vtable-events-api", "serve"]
