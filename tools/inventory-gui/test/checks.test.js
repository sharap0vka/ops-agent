'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { runChecks } = require('../src/checks');

const INVENTORY = [
    'version: 1',
    'servers:',
    '  - name: web01',
    '    fqdn: "TODO(user): FQDN"',
    '    roles: [web]',
    '    os: CentOS 9',
    '    ssh: "opsagent / 22 / ssh-agent"',
    '    site_url: "https://example.ru/"',
    '    nginx_access: /var/log/nginx/access.log',
    '    nginx_error: /var/log/nginx/error.log',
    '    nginx_log_format: main',
    '    mod_php: да',
    '    apache_access: /var/log/httpd/access.log',
    '    apache_error: /var/log/httpd/error.log',
    '    apache_log_format: combined',
    '    php_error: /var/log/php/error.log',
    '    mysql_slow: /var/log/mysql/slow.log',
    '    mysql_version: 8.0.36',
    '    performance_schema: ON',
    '    mysql_options_file: "opsagent / 600"',
    '    backup_dir: /backup',
    '    cron_source: bitrix',
    '    table_prefix: b_',
    '    notes: основная площадка',
    ''
].join('\n');

const PLAYBOOK = [
    '# Плейбук: nginx-5xx',
    '## 1. Цель и когда применять',
    '## 2. Пороги',
    '## 3. Входные параметры',
    '## 4. Шаги',
    '`scripts/system/sys-snapshot.sh`',
    '## 5. Что считать аномалией',
    '## 6. Интерпретация и гипотезы',
    '## 7. Формат отчёта',
    'По `templates/report.md`.',
    '## 8. Запреты и ограничения',
    ''
].join('\n');

const TEMPLATE = [
    '---',
    'date: YYYY-MM-DD',
    'server: <имя>',
    'scenario: <scenario>',
    'period: <period>',
    'status: <status>',
    'tags: [ops-report]',
    '---',
    '',
    '## Краткий итог',
    '## Факты',
    '## Гипотезы',
    '## Рекомендации для человека',
    '## Доказательства',
    '## Ограничения',
    ''
].join('\n');

const RULES = [
    '# Правила',
    '## 1. Роль и режим',
    '## 2. Запреты',
    '## 3. Разрешённые команды',
    '## 4. Порядок работы',
    '`servers/inventory.yaml`',
    '## 5. Доказательность',
    '## 6. Отчёт',
    '## 7. Данные и секреты',
    ''
].join('\n');

function catalog(overrides = {}) {
    return {
        files: Object.assign(
            {
                'servers/inventory.yaml': INVENTORY,
                'playbooks/nginx-5xx.md': PLAYBOOK,
                'templates/report.md': TEMPLATE,
                'RULES.md': RULES,
                'AGENTS.md': '# AGENTS\n\nПравила в RULES.md.\n'
            },
            overrides
        ),
        scripts: ['scripts/system/sys-snapshot.sh']
    };
}

test('полный корректный каталог не даёт ошибок', () => {
    const result = runChecks(catalog());
    assert.equal(result.summary.errors, 0, JSON.stringify(result.issues));
});

test('битый YAML даёт ошибку', () => {
    const result = runChecks(catalog({ 'servers/inventory.yaml': 'version: 1\n' }));
    assert.ok(result.issues.some((item) => item.severity === 'error' && /servers/.test(item.message)));
});

test('устаревшая ссылка на inventory.md — ошибка', () => {
    const result = runChecks(catalog({ 'playbooks/nginx-5xx.md': `${PLAYBOOK}\nservers/inventory.md\n` }));
    assert.ok(result.issues.some((item) => item.severity === 'error' && /inventory\.md/.test(item.message)));
});

test('нехватка раздела плейбука — ошибка', () => {
    const playbook = PLAYBOOK.replace('## 8. Запреты и ограничения', '');
    const result = runChecks(catalog({ 'playbooks/nginx-5xx.md': playbook }));
    assert.ok(result.issues.some((item) => item.severity === 'error' && /Запреты и ограничения/.test(item.message)));
});

test('шаблон без frontmatter-ключа — ошибка', () => {
    const template = TEMPLATE.replace('status: <status>\n', '');
    const result = runChecks(catalog({ 'templates/report.md': template }));
    assert.ok(result.issues.some((item) => item.severity === 'error' && /status/.test(item.message)));
});

test('ссылка на несуществующий скрипт — предупреждение', () => {
    const playbook = PLAYBOOK.replace('scripts/system/sys-snapshot.sh', 'scripts/system/missing.sh');
    const result = runChecks(catalog({ 'playbooks/nginx-5xx.md': playbook }));
    assert.ok(result.issues.some((item) => item.severity === 'warning' && /missing\.sh/.test(item.message)));
});

test('указатель AGENTS без RULES — ошибка', () => {
    const result = runChecks(catalog({ 'AGENTS.md': '# AGENTS\n' }));
    assert.ok(result.issues.some((item) => item.severity === 'error' && /RULES\.md/.test(item.message)));
});
