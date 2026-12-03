import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('./post-create.sh', import.meta.url));

for (const [failure, directory] of [
  ['', ''],
  ['rustup target add wasm32v1-none', ''],
  ['cargo fmt --all -- --check', ''],
  ['npm ci', 'root'],
  ['npm ci', 'app'],
  ['npx playwright install chromium', 'app'],
  ['cargo build --workspace --locked', ''],
  ['cargo test --workspace --lib --target x86_64-unknown-linux-gnu', ''],
  ['npm run build', ''],
]) {
  test(`post-create preserva workspace e propaga falha: ${failure || 'nenhuma'} ${directory}`, () => {
    const temporary = mkdtempSync(path.join(tmpdir(), 'mandacaru-devcontainer-'));
    try {
      const workspace = path.join(temporary, 'workspace com espaços');
      const bin = path.join(temporary, 'bin');
      mkdirSync(path.join(workspace, '.devcontainer'), { recursive: true });
      mkdirSync(path.join(workspace, '.cargo'));
      mkdirSync(path.join(workspace, 'app'));
      mkdirSync(bin);
      copyFileSync(source, path.join(workspace, '.devcontainer', 'post-create.sh'));
      const config = path.join(workspace, '.cargo', 'config.toml');
      writeFileSync(config, '[build]\njobs = 19\n');
      const stub = `#!/bin/bash
printf '%s|%s|%s\\n' "$(basename "$0")" "$PWD" "$*" >> "$TEST_LOG"
if [[ "$(basename "$0") $*" == "$FAIL_COMMAND" && ( -z "$FAIL_CWD" || "$PWD" == "$FAIL_CWD" ) ]]; then
  echo "diagnóstico original da falha" >&2
  for ((i = 0; i < 30; i++)); do echo "detalhe $i" >&2; done
  exit 23
fi
`;
      for (const command of ['rustc', 'cargo', 'stellar', 'node', 'npm', 'npx', 'ctg', 'rustup', 'git']) {
        writeFileSync(path.join(bin, command), stub, { mode: 0o755 });
      }
      const log = path.join(temporary, 'commands.log');
      const result = spawnSync('/bin/bash', [path.join(workspace, '.devcontainer', 'post-create.sh')], {
        cwd: temporary,
        encoding: 'utf8',
        env: {
          ...process.env, PATH: `${bin}:/usr/bin:/bin`, TEST_LOG: log, FAIL_COMMAND: failure,
          FAIL_CWD: directory === 'root' ? workspace : directory === 'app' ? path.join(workspace, 'app') : '',
        },
      });
      assert.equal(result.status, failure ? 23 : 0, result.stderr);
      assert.equal(readFileSync(config, 'utf8'), '[build]\njobs = 19\n');
      const calls = readFileSync(log, 'utf8').split('\n');
      if (failure) {
        assert.doesNotMatch(result.stdout, /Devcontainer setup complete!/);
        assert.match(result.stdout + result.stderr, /diagnóstico original da falha/);
        if (failure === 'npm ci' && directory === 'root') {
          assert.ok(!calls.includes(`npm|${path.join(workspace, 'app')}|ci`));
        }
        if (failure === 'npm ci') {
          assert.ok(!calls.includes(`cargo|${workspace}|build --workspace --locked`));
        }
        if (failure === 'npx playwright install chromium') {
          assert.ok(!calls.includes(`cargo|${workspace}|build --workspace --locked`));
        }
      } else {
        assert.ok(calls.includes(`cargo|${workspace}|fmt --all -- --check`));
        assert.ok(calls.includes(`npm|${workspace}|ci`));
        assert.ok(calls.includes(`npm|${path.join(workspace, 'app')}|ci`));
        assert.ok(calls.includes(`npx|${path.join(workspace, 'app')}|playwright install chromium`));
        assert.ok(calls.indexOf(`npm|${workspace}|ci`) < calls.indexOf(`npm|${path.join(workspace, 'app')}|ci`));
        assert.ok(calls.indexOf(`npm|${path.join(workspace, 'app')}|ci`) < calls.indexOf(`npx|${path.join(workspace, 'app')}|playwright install chromium`));
        assert.ok(calls.includes(`cargo|${workspace}|build --workspace --locked`));
        assert.ok(calls.includes(`git|${path.join(workspace, 'app')}|config --global --add safe.directory ${workspace}`));
      }
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  });
}
