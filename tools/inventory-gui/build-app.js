'use strict';

/**
 * Собирает настольное приложение: веб-интерфейс, затем release-сборку Tauri
 * и копирует готовый exe в dist/OpsAgentInventory.exe.
 */

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;

function run(command, args) {
    const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
}

run(process.execPath, [path.join(root, 'build-web.js')]);
run('cargo', ['build', '--release', '--manifest-path', path.join(root, 'src-tauri', 'Cargo.toml')]);

const exe = path.join(root, 'src-tauri', 'target', 'release', 'ops-agent-inventory.exe');
if (!fs.existsSync(exe)) {
    console.error(`не найден собранный exe: ${exe}`);
    process.exit(1);
}

const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const target = path.join(distDir, 'OpsAgentInventory.exe');
fs.copyFileSync(exe, target);
console.log(`собрано: ${target} (${(fs.statSync(target).size / 1024 / 1024).toFixed(1)} МБ)`);
