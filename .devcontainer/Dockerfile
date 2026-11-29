# Devcontainer for Mandacaru Escrow
# Rust 1.100.0 + Stellar CLI 28.0.0 + Node 22 + wasm32v1-none target

ARG RUST_VERSION=1.100.0
ARG STELLAR_CLI_VERSION=28.0.0
ARG NODE_VERSION=22

FROM rust:${RUST_VERSION}-bookworm AS base

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    build-essential \
    pkg-config \
    libssl-dev \
    protobuf-compiler \
    git \
    jq \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js via fnm
ARG NODE_VERSION
ENV FNM_DIR="/root/.fnm"
ENV PATH="${FNM_DIR}:${PATH}"
RUN curl -fsSL https://fnm.vercel.app/install | bash -s -- --skip-shell \
    && . ~/.bashrc \
    && fnm install ${NODE_VERSION} \
    && fnm default ${NODE_VERSION} \
    && fnm use ${NODE_VERSION} \
    && corepack enable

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

# Install cargo-nextest for faster tests
RUN cargo binstall -y nextest

# Verify installations
RUN rustc --version && cargo --version && stellar --version && node --version && npm --version

# Create vscode user (devcontainers feature handles this, but ensure groups)
RUN usermod -aG docker vscode 2>/dev/null || true

WORKDIR /workspaces/mandacaru