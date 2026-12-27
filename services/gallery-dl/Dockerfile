FROM rust:1-bookworm AS gallery-dl-rs-build
RUN apt-get update && apt-get install -y --no-install-recommends git build-essential pkg-config \
    && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 https://github.com/aagedal/gallery-dl-rs.git /src/gallery-dl-rs \
    && cd /src/gallery-dl-rs \
    && cargo build --release --locked

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8080
WORKDIR /app
COPY --from=gallery-dl-rs-build /src/gallery-dl-rs/target/release/gallery-dl-rs /usr/local/bin/gallery-dl-rs
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
EXPOSE 8080
USER 10001
CMD ["python", "app.py"]
