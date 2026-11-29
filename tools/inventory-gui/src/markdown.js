(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsLegacyMarkdown = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    /**
     * Разбор старого servers/inventory.md — только для импорта в YAML.
     * Новый реестр этот формат не использует.
     */

    const LEGACY_FIELDS = [
        { key: 'fqdn', label: 'Имя (hostname/FQDN)' },
        { key: 'roles', label: 'Роли' },
        { key: 'os', label: 'ОС' },
        { key: 'ssh', label: 'SSH' },
        { key: 'siteUrl', label: 'URL сайта' },
        { key: 'nginxAccess', label: 'nginx access log' },
        { key: 'nginxError', label: 'nginx error log' },
        {
            key: 'nginxFormat',
            label: 'nginx log_format (есть ли `$request_time`, `$upstream_response_time`)'
        },
        { key: 'modPhp', label: 'PHP: работает как Apache mod_php (да / нет)' },
        { key: 'apacheAccess', label: 'Apache access log' },
        { key: 'apacheError', label: 'Apache error log' },
        { key: 'apacheFormat', label: 'Apache LogFormat (есть ли `%D` или `%T` — время обработки)' },
        { key: 'phpError', label: 'PHP error log' },
        {
            key: 'mysqlSlow',
            label: "MySQL slow log (путь или «определять через `SHOW VARIABLES LIKE 'slow_query_log_file'`»)"
        },
        { key: 'mysqlVersion', label: 'MySQL/Percona версия' },
        { key: 'performanceSchema', label: '`performance_schema`' },
        {
            key: 'mysqlOptionsFile',
            label: 'Файл опций клиента MySQL (`$HOME/.ops-agent.my.cnf`, права 600)'
        },
        { key: 'backupDir', label: 'Каталог резервных копий' },
        { key: 'cronSource', label: 'Источник cron (пользователь / файлы)' },
        { key: 'tablePrefix', label: 'Префикс таблиц Bitrix (обычно `b_`)' },
        { key: 'notes', label: 'Примечания' }
    ];

    const LABELS = [...LEGACY_FIELDS].sort((a, b) => b.label.length - a.label.length);

    function detectEol(text) {
        return /\r\n/.test(text) ? '\r\n' : '\n';
    }

    function parse(raw) {
        if (typeof raw !== 'string') throw new TypeError('ожидался текст файла');
        const bom = raw.charCodeAt(0) === 0xfeff;
        const text = bom ? raw.slice(1) : raw;
        const eol = detectEol(text);
        const lines = text.replace(/\r\n/g, '\n').split('\n');
        const issues = [];

        const sectionIndex = lines.findIndex((line) => /^##\s+Серверы\s*$/.test(line));
        if (sectionIndex === -1) {
            return {
                bom,
                eol,
                missingSection: true,
                servers: [],
                duplicateNames: [],
                issues: [{ line: 1, message: 'нет секции "## Серверы"' }]
            };
        }

        let endIndex = lines.length;
        for (let i = sectionIndex + 1; i < lines.length; i += 1) {
            if (/^##\s+/.test(lines[i])) {
                endIndex = i;
                break;
            }
        }

        const servers = [];
        const outerServers = [];
        for (let i = 0; i < sectionIndex; i += 1) {
            const match = lines[i].match(/^###\s+(.+?)\s*$/);
            if (match && match[1] !== '<имя сервера>') outerServers.push(match[1]);
        }

        let current = null;
        for (let i = sectionIndex + 1; i < endIndex; i += 1) {
            const line = lines[i];
            const lineNo = i + 1;
            const serverMatch = line.match(/^###\s+(.+?)\s*$/);
            if (serverMatch) {
                current = { name: serverMatch[1], fields: {}, extraLines: [], line: lineNo };
                servers.push(current);
                continue;
            }
            if (!current) {
                if (line.trim() !== '') issues.push({ line: lineNo, message: 'строка вне записи сервера' });
                continue;
            }
            let matched = null;
            for (const field of LABELS) {
                const prefix = `- ${field.label}:`;
                if (line.startsWith(prefix)) {
                    matched = { key: field.key, value: line.slice(prefix.length).trim() };
                    break;
                }
            }
            if (matched) {
                current.fields[matched.key] = matched.value;
            } else if (line.trim() !== '') {
                current.extraLines.push(line);
            }
        }

        const seen = new Map();
        const duplicateNames = [];
        for (const server of servers) {
            if (seen.has(server.name)) duplicateNames.push(server.name);
            else seen.set(server.name, true);
        }

        return { bom, eol, missingSection: false, servers, outerServers, duplicateNames, issues };
    }

    function stripTicks(value) {
        return String(value == null ? '' : value)
            .trim()
            .replace(/^`+|`+$/g, '')
            .trim();
    }

    function todoCount(server) {
        return LEGACY_FIELDS.filter((field) => {
            const value = stripTicks((server.fields || {})[field.key]);
            return value === '' || /^TODO\(user\)/i.test(value);
        }).length;
    }

    return { LEGACY_FIELDS, parse, todoCount, stripTicks, detectEol };
});
