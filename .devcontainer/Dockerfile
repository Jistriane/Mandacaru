# Devcontainer for Mandacaru Escrow
# Rust 1.100.0 + Stellar CLI 28.0.0 + Node 22 + wasm32v1-none target

ARG RUST_VERSION=1.100.0
ARG STELLAR_CLI_VERSION=28.0.0
ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm AS node
FROM rust:${RUST_VERSION}-bookworm AS base

# Install Rust build tools and headless Chromium runtime libraries
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    build-essential \
    pkg-config \
    libssl-dev \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libatspi2.0-0 \
    libdbus-1-3 \
    libgbm1 \
    libnspr4 \
    libnss3 \
    libudev1 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    protobuf-compiler \
    git \
    jq \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js and npm for all users
COPY --from=node /usr/local/ /usr/local/

# Install Stellar CLI
ARG STELLAR_CLI_VERSION
RUN curl -fsSL https://github.com/stellar/stellar-cli/releases/download/v${STELLAR_CLI_VERSION}/stellar-cli-${STELLAR_CLI_VERSION}-x86_64-unknown-linux-gnu.tar.gz \
    | tar -xz -C /usr/local/bin \
    && stellar --version

# Add wasm32v1-none target for Soroban
RUN rustup target add wasm32v1-none

# Install cargo tools
RUN cargo install --locked \
    cargo-audit \
    cargo-deny \
    cargo-cyclonedx \
    cargo-fuzz \
    cargo-nextest \
    cargo-hack \
    cargo-sort \
    cargo-udeps \
    cargo-machete \
    cargo-outdated \
    cargo-tree \
    cargo-make \
    cargo-watch \
    cargo-edit \
    cargo-release \
    cargo-binstall

RUN rustup component add clippy rustfmt

# Create the remote user and make the shared Rust installation writable
RUN useradd --create-home --user-group --shell /bin/bash vscode \
    && chown -R vscode:vscode "$CARGO_HOME" "$RUSTUP_HOME"

# Verify the same user that runs post-create can access the tools
RUN su -s /bin/bash vscode -c 'rustc --version && cargo --version && cargo clippy --version && cargo fmt --version && stellar --version && node --version && npm --version && rustup target list --installed | grep -Fx wasm32v1-none'

WORKDIR /workspaces/mandacaru