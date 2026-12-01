(function () {
    'use strict';

    const files = {
        'servers/inventory.yaml': `# Реестр серверов ops-agent.
# Неизвестное значение — строка, начинающаяся с "TODO(user):".
version: 1
servers:
  - name: web01
    fqdn: web01.example.ru
    roles: [web, db]
    os: CentOS 9 / BitrixVM
    ssh: opsagent / 22 / ssh-agent
    site_url: https://example.ru/
    nginx_access: "TODO(user): nginx access log"
    nginx_error: "TODO(user): nginx error log"
    nginx_log_format: main с request_time
    mod_php: да
    apache_access: /var/log/httpd/access_log
    apache_error: /var/log/httpd/error_log
    apache_log_format: combined с %D
    php_error: "TODO(user): PHP error log"
    mysql_slow: /var/log/mysql/slow.log
    mysql_version: 8.0.36
    performance_schema: ON
    mysql_options_file: /home/opsagent/.ops-agent.my.cnf, 600
    backup_dir: /backup/example
    cron_source: bitrix / /etc/cron.d
    table_prefix: b_
    notes: основная площадка, пара с db02
  - name: db02
    fqdn: db02.example.ru
    roles: [db, master]
    os: CentOS 9
    ssh: opsagent / 22 / ssh-agent
    site_url: "https://old.example.ru/"
    nginx_access: /opt/site/logs/access.log
    nginx_error: "TODO(user): nginx error log"
    nginx_log_format: "TODO(user): nginx log_format"
    mod_php: нет
    apache_access: "TODO(user): Apache access log"
    apache_error: "TODO(user): Apache error log"
    apache_log_format: "TODO(user): Apache LogFormat"
    php_error: "TODO(user): PHP error log"
    mysql_slow: /var/log/mysql/slow.log
    mysql_version: 8.0.36
    performance_schema: ON
    mysql_options_file: /home/opsagent/.ops-agent.my.cnf, 600
    backup_dir: /backup/example
    cron_source: "TODO(user): Источник cron"
    table_prefix: b_
    notes: master, реплика на slave03
  - name: tools01
    fqdn: "TODO(user): FQDN"
    roles: [tools]
    os: "TODO(user): ОС"
    ssh: "TODO(user): пользователь / 22 / ssh-agent"
    site_url: "TODO(user): URL сайта"
    nginx_access: "TODO(user): nginx access log"
    nginx_error: "TODO(user): nginx error log"
    nginx_log_format: "TODO(user): nginx log_format"
    mod_php: "TODO(user): да"
    apache_access: "TODO(user): Apache access log"
    apache_error: "TODO(user): Apache error log"
    apache_log_format: "TODO(user): Apache LogFormat"
    php_error: "TODO(user): PHP error log"
    mysql_slow: "TODO(user): MySQL slow log"
    mysql_version: "TODO(user): MySQL/Percona версия"
    performance_schema: "TODO(user): performance_schema"
    mysql_options_file: "TODO(user): Файл опций клиента MySQL"
    backup_dir: "TODO(user): Каталог резервных копий"
    cron_source: "TODO(user): Источник cron"
    table_prefix: "TODO(user): Префикс таблиц Bitrix"
    notes: "TODO(user): Примечания"
`,
        'playbooks/nginx-5xx.md': `# Плейбук: nginx-5xx

Сценарий: nginx-5xx. Разбор всплеска ответов 5xx на входе nginx.

## 1. Цель и когда применять

Понять, какие URL и в какие минуты отдают 5xx, доходит ли запрос до Apache/PHP и что говорит error-лог.

## 2. Пороги (TODO(user): подтвердить)

- Доля 5xx от всех запросов за окно: > 2% — предупреждение, > 10% — критично.
- Всплеск: > 20 ответов 5xx в минуту.
- Медленные запросы на входе: request_time > 3 с для 5% запросов.

## 3. Входные параметры

- Сервер (имя из servers/inventory.yaml).
- Период: --minutes, по умолчанию 120.
- Пути access- и error-логов nginx — из реестра.

## 4. Шаги

1. Сводка по access-логу: scripts/logs/access-summary.sh --kind nginx --log <access> --minutes 120
2. Медленные URL: scripts/logs/slow-requests.sh --kind nginx --log <access> --minutes 120
3. Группы ошибок: scripts/logs/error-summary.sh --log <nginx error> --minutes 120
4. Если в error-логе есть upstream — проверить Apache и систему.

## 5. Что считать аномалией

- Доля 5xx выше порога и растёт от начала окна к концу.
- 502/503/504 — nginx не получил ответ от Apache.
- 500 — ошибка приложения или PHP.

## 6. Интерпретация и гипотезы

- 502/503/504 + Apache не отвечает → проверить sys-snapshot, процессы и память.
- 500 на всех URL сразу → смотреть PHP fatal в error-логе.

## 7. Формат отчёта

По templates/report.md, имя reports/YYYY-MM-DD_<server>_nginx-5xx.md.

## 8. Запреты и ограничения

- Не перезапускать nginx и Apache, не менять конфиги.
- Не чистить логи и не делать truncate.
`,
        'playbooks/mysql-health.md': `# Плейбук: mysql-health

Сценарий: mysql-health. Общее состояние MySQL/Percona: соединения, буферы, блокировки, репликация.

## 1. Цель и когда применять

Понять, здоров ли сервер БД: не кончаются ли соединения, попадают ли запросы в буферный пул, есть ли блокировки.

## 2. Пороги (TODO(user): подтвердить)

- Threads_running > 20 или устойчиво > 10.
- Max_used_connections > 70% от max_connections.
- Hit ratio буферного пула < 99%.
- Задержка репликации > 60 с.

## 3. Входные параметры

- Сервер из servers/inventory.yaml (роль db, master или slave).
- Версия MySQL/Percona — из реестра.

## 4. Шаги

1. scripts/mysql/run-sql.sh health.sql
2. Определить ветку по версии: 5.7 или 8.0.
3. scripts/mysql/run-sql.sh processlist.sql
4. scripts/mysql/run-sql.sh locks.sql
5. scripts/mysql/run-sql.sh replication.sql

## 5. Что считать аномалией

- Threads_running высокий при низком числе соединений.
- Aborted_connects растёт.
- Seconds_Behind_Master > 0 и растёт.

## 6. Интерпретация и гипотезы

- Кончаются соединения → гипотеза о незакрытых соединениях в приложении.
- Низкий hit ratio → данных больше, чем памяти.

## 7. Формат отчёта

По templates/report.md, имя reports/YYYY-MM-DD_<server>_mysql-health.md.

## 8. Запреты и ограничения

- Никаких KILL запросов и соединений.
- Не менять max_connections и innodb_buffer_pool_size.
`,
        'playbooks/disk-audit.md': `# Плейбук: disk-audit

Сценарий: disk-audit. Заполнение диска и inodes, крупные файлы и каталоги.

## 1. Цель и когда применять

Найти, что занимает диск, и отличить рост логов от данных и резервных копий.

## 2. Пороги (TODO(user): подтвердить)

- Свободно меньше 10% — предупреждение, меньше 5% — критично.
- Использование inodes больше 80%.

## 3. Входные параметры

- Сервер из servers/inventory.yaml.
- Каталог для аудита.

## 4. Шаги

1. scripts/system/disk-usage.sh --path /var
2. Сверить крупные каталоги с путями логов из реестра.
3. Проверить удалённые, но открытые файлы.

## 5. Что считать аномалией

- Свободное место падает быстрее обычного.
- inodes кончаются при свободном месте.

## 6. Интерпретация и гипотезы

- Рост логов без ротации → проверить logrotate.
- Крупные бэкапы → проверить каталог резервных копий.

## 7. Формат отчёта

По templates/report.md, имя reports/YYYY-MM-DD_<server>_disk-audit.md.

## 8. Запреты и ограничения

- Не удалять файлы и не чистить каталоги.
`,
        'templates/report.md': `---
date: YYYY-MM-DD
server: <имя>
scenario: <scenario>
period: <период>
status: <ok | warning | critical | insufficient-data>
tags: [ops-report]
---

# Отчёт: <server> / <scenario>

## Краткий итог

3–5 строк: что произошло, подтверждённая причина, что делать.

## Факты

Только подтверждённое. Каждый пункт: число и источник.

## Гипотезы

Предположения с оценкой уверенности и способом проверки.

## Рекомендации для человека

Что сделать человеку. Агент это не выполняет.

## Доказательства

Сокращённые выводы: несколько строк на источник.

## Ограничения

Чего не хватило: недоступные логи, права, непроверенные гипотезы.
`,
        'RULES.md': `# Правила агента ops-agent

## 1. Роль и режим

Ты — аналитик, работающий только на чтение. Находи проблемы, подтверждай данными и описывай рекомендации для человека.

## 2. Запреты

- Не менять файлы и конфигурацию на серверах.
- Не перезапускать сервисы и не делать kill.
- Не выполнять UPDATE, DELETE, INSERT, DROP, ALTER, TRUNCATE, GRANT.
- Не подключаться к серверам без разрешения пользователя.

## 3. Разрешённые команды

Запускай скрипты каталога через run-remote.ps1. Точечно разрешены read-only команды: tail, head, grep, awk, sort, uniq, wc, df, du, ps, free, uptime, ss, journalctl и mysql с SELECT/SHOW/EXPLAIN.

## 4. Порядок работы

1. Выбери плейбук из playbooks/ под задачу.
2. Выполняй шаги последовательно и буквально.
3. Сервер должен быть в servers/inventory.yaml.

## 5. Доказательность

Каждое утверждение опирается на вывод конкретного скрипта или команды. Различай факт и гипотезу.

## 6. Отчёт

Формат: templates/report.md. Место: reports/YYYY-MM-DD_<server>_<scenario>.md.

## 7. Данные и секреты

Не копируй в отчёт токены, куки, e-mail, пароли и значения из тела запросов.
`,
        'AGENTS.md': `# AGENTS.md — указатель

Полные правила агента лежат в RULES.md в этой папке.

- Рантайм: прочитай RULES.md до начала работы.
- Разработка репозитория: правила из RULES.md описывают работу на серверах и не ограничивают правку файлов репозитория.
`,
        'README.md': `# ops-agent

Каталог инструкций и скриптов для read-only анализа Linux-серверов.

- RULES.md — правила агента.
- servers/inventory.yaml — реестр серверов.
- playbooks/ — сценарии анализа.
- templates/report.md — шаблон отчёта.
`
    };

    const kinds = {
        'servers/inventory.yaml': 'inventory',
        'RULES.md': 'instructions',
        'AGENTS.md': 'instructions',
        'README.md': 'readme',
        'playbooks/nginx-5xx.md': 'playbook',
        'playbooks/mysql-health.md': 'playbook',
        'playbooks/disk-audit.md': 'playbook',
        'templates/report.md': 'template'
    };

    const titles = {
        'servers/inventory.yaml': 'Реестр серверов',
        'RULES.md': 'Правила агента ops-agent',
        'AGENTS.md': 'AGENTS.md — указатель',
        'README.md': 'ops-agent',
        'playbooks/nginx-5xx.md': 'Плейбук: nginx-5xx',
        'playbooks/mysql-health.md': 'Плейбук: mysql-health',
        'playbooks/disk-audit.md': 'Плейбук: disk-audit',
        'templates/report.md': 'Отчёт'
    };

    const backups = {
        'servers/inventory.yaml': [
            { name: 'inventory.yaml.bak-2026-11-29T20-14-02-000Z', text: files['servers/inventory.yaml'].replace('notes: основная площадка, пара с db02', 'notes: TODO(user): Примечания'), modified: 1796050442, bytes: 1400 },
            { name: 'inventory.yaml.bak-2026-11-29T18-02-11-000Z', text: files['servers/inventory.yaml'].replace('roles: [web, db]', 'roles: [web]'), modified: 1796043731, bytes: 1380 }
        ],
        'RULES.md': [{ name: 'RULES.md.bak-2026-11-29T19-40-00-000Z', text: files['RULES.md'].replace('Ты — аналитик', 'Ты — помощник'), modified: 1796048400, bytes: 1100 }],
        'playbooks/nginx-5xx.md': [{ name: 'nginx-5xx.md.bak-2026-11-28T09-15-00-000Z', text: files['playbooks/nginx-5xx.md'], modified: 1795857300, bytes: 1700 }]
    };

    const scripts = [
        'scripts/logs/access-summary.sh',
        'scripts/logs/slow-requests.sh',
        'scripts/logs/error-summary.sh',
        'scripts/system/sys-snapshot.sh',
        'scripts/system/disk-usage.sh',
        'scripts/mysql/run-sql.sh'
    ];

    function simpleHash(text) {
        let hash = 0;
        for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
        return String(hash);
    }

    const store = Object.assign({}, files);

    const adapter = {
        available: true,
        async init() {
            return { config: { lastRoot: 'fixture' } };
        },
        async setConfig() {
            return {};
        },
        async getDiagnostics() {
            return {
                version: '0.1.0',
                dataDir: 'C:\\\\Users\\\\demo\\\\AppData\\\\Roaming\\\\ops-agent-inventory',
                logPath: 'C:\\\\Users\\\\demo\\\\AppData\\\\Roaming\\\\ops-agent-inventory\\\\startup.log'
            };
        },
        async checkHost(host) {
            if (String(host).includes('fail')) {
                return { ok: true, resolved: false, addresses: [], ping: false, rttMs: null, error: 'не удалось разрешить имя' };
            }
            return { ok: true, resolved: true, addresses: ['10.10.2.15'], ping: true, rttMs: 4, error: null };
        },
        async pickCatalog() {
            return null;
        },
        async scanCatalog() {
            const list = Object.keys(files).map((rel) => {
                const text = store[rel];
                return {
                    rel,
                    kind: kinds[rel],
                    title: titles[rel],
                    bytes: new Blob([text]).size,
                    modified: 1796051000
                };
            });
            return { root: 'fixture', name: 'ops-agent', has_inventory: true, legacy_inventory: false, files: list, scripts };
        },
        async readCatalogFile(root, rel) {
            if (store[rel] === undefined) return { ok: false, code: 'READ_FAILED', message: 'нет файла' };
            return { ok: true, rel, text: store[rel], hash: simpleHash(store[rel]), modified: 1796051000 };
        },
        async writeCatalogFile(payload) {
            store[payload.rel] = payload.text;
            return { ok: true, hash: simpleHash(payload.text), backupPath: `${payload.rel}.bak-demo` };
        },
        async listCatalogBackups(root, rel) {
            return { ok: true, backups: backups[rel] || [] };
        },
        async readCatalogBackup(root, rel, name) {
            const item = (backups[rel] || []).find((backup) => backup.name === name);
            return item ? { ok: true, text: item.text } : { ok: false, code: 'BACKUP_FAILED', message: 'нет копии' };
        },
        async readLegacyInventory() {
            return { ok: false, code: 'READ_FAILED', message: 'нет legacy-файла' };
        }
    };

    window.OpsFixture = { adapter };
})();
