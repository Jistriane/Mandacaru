#!/usr/bin/env bash
# Post-create setup for Mandacaru devcontainer
# Runs after container creation to set up the development environment

set -euo pipefail

echo "🚀 Setting up Mandacaru devcontainer..."

# Ensure we're in the workspace
cd /workspaces/mandacaru

# Verify tool versions
echo "📋 Verifying tool versions..."
rustc --version
cargo --version
stellar --version
node --version
npm --version
ctg --version 2>/dev/null || echo "ctg not installed globally (will use npx)"

# Install wasm32v1-none target if not present
echo "🎯 Ensuring wasm32v1-none target..."
rustup target add wasm32v1-none 2>/dev/null || true

# Install frontend dependencies
echo "📦 Installing frontend dependencies..."
cd /workspaces/mandacaru/app
npm ci

# Build contracts (native for tests)
echo "🔨 Building contracts (native)..."
cd /workspaces/mandacaru
cargo build --workspace --locked 2>&1 | tail -20

# Run tests to verify setup
echo "🧪 Running quick test verification..."
cargo test --workspace --lib --target x86_64-unknown-linux-gnu 2>&1 | tail -10

# Build frontend to verify
echo "🌐 Building frontend..."
cd /workspaces/mandacaru/app
npm run build 2>&1 | tail -5

# Setup git hooks (optional)
echo "🔧 Setting up git configuration..."
git config --global --add safe.directory /workspaces/mandacaru 2>/dev/null || true

# Create cargo config for faster builds
mkdir -p /workspaces/mandacaru/.cargo
cat > /workspaces/mandacaru/.cargo/config.toml << 'EOF'
[build]
jobs = 4

[target.wasm32v1-none]
linker = "lld"
rustflags = [
  "-C", "link-arg=--import-memory",
  "-C", "link-arg=--max-memory=512",
  "-C", "opt-level=z",
]

[profile.release]
opt-level = "z"
lto = true
codegen-units = 1
panic = "abort"
strip = true

[profile.test]
opt-level = 2
debug = 2
EOF

echo "✅ Devcontainer setup complete!"
echo ""
echo "Available commands:"
echo "  ctg doctor --network futurenet --source deployer"
echo "  cargo test --workspace --lib --target x86_64-unknown-linux-gnu"
echo "  cargo build --release --target wasm32v1-none"
echo "  cd app && npm run dev"
echo ""
echo "Happy coding! 🌵"