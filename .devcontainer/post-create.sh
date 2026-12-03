#!/usr/bin/env bash
# Post-create setup for Mandacaru devcontainer
# Runs after container creation to set up the development environment

set -euo pipefail

echo "🚀 Setting up Mandacaru devcontainer..."

# Ensure we're in the workspace containing this script
workspace_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$workspace_root"

# Verify tool versions
echo "📋 Verifying tool versions..."
rustc --version
cargo --version
stellar --version
node --version
npm --version

# Install wasm32v1-none target if not present
echo "🎯 Ensuring wasm32v1-none target..."
rustup target add wasm32v1-none

# Verify Rust formatting before compiling the workspace
echo "🧹 Checking Rust formatting..."
cargo fmt --all -- --check

# Install workspace dependencies
echo "📦 Installing workspace dependencies..."
npm ci

# Install frontend dependencies
echo "📦 Installing frontend dependencies..."
cd "$workspace_root/app"
npm ci
npx playwright install chromium

# Build contracts (native for tests)
echo "🔨 Building contracts (native)..."
cd "$workspace_root"
cargo build --workspace --locked

# Run tests to verify setup
echo "🧪 Running quick test verification..."
cargo test --workspace --lib --target x86_64-unknown-linux-gnu

# Build frontend to verify
echo "🌐 Building frontend..."
cd "$workspace_root/app"
npm run build

# Mark this workspace safe for Git
echo "🔧 Setting up git configuration..."
git config --global --add safe.directory "$workspace_root"

echo "✅ Devcontainer setup complete!"
echo ""
echo "Available commands:"
echo "  npm run build  # from workspace root, builds contracts via Caatinga"
echo "  cargo test --workspace --lib --target x86_64-unknown-linux-gnu"
echo "  cargo build --release --target wasm32v1-none"
echo "  cd app && npm run dev"
echo ""
echo "Happy coding! 🌵"