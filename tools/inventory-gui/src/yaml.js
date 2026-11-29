(function (root, factory) {
    let api;
    if (typeof module === 'object' && module.exports) api = factory(require('./schema'));
    else api = factory(root.OpsSchema);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsYaml = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema) {
    'use strict';

    /**
     * Разбор и сборка servers/inventory.yaml.
     *
     * Поддерживается ровно формат приложения: верхнеуровневые version/servers,
     * записи серверов плоскими ключами, inline-массив ролей, кавычки и
     * комментарии. Незнакомые строки записи сохраняются как есть.
     */

    const { FIELDS, isTodo, todoFor, fieldByYaml, defaultFields } = Schema;

    const DEFAULT_HEADER = [
        '# Реестр серверов ops-agent.',
        '# Неизвестное значение — строка, начинающаяся с "TODO(user):".',
        '# Секреты не хранятся: только место, где лежит ключ.'
    ];

    function createEmptyDoc() {
        return {
            version: 1,
            preamble: [...DEFAULT_HEADER],
            between: [],
            servers: [],
            tail: [],
            eol: '\n',
            bom: false
        };
    }

    function countIndent(line) {
        let i = 0;
        while (i < line.length && line[i] === ' ') i += 1;
        return i;
    }

    function stripBom(raw) {
        return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    }

    function detectEol(text) {
        return /\r\n/.test(text) ? '\r\n' : '\n';
    }

    function parseScalar(raw) {
        const text = String(raw == null ? '' : raw).trim();
        if (text === '' || text === 'null' || text === '~') return { value: '' };
        if (text[0] === '"') {
            let out = '';
            let i = 1;
            let closed = false;
            while (i < text.length) {
                const ch = text[i];
                if (ch === '\\') {
                    const next = text[i + 1];
                    if (next === 'n') out += '\n';
                    else if (next === 'r') out += '\r';
                    else if (next === 't') out += '\t';
                    else if (next === '"') out += '"';
                    else if (next === '\\') out += '\\';
                    else out += next == null ? '' : next;
                    i += 2;
                    continue;
                }
                if (ch === '"') {
                    closed = true;
                    i += 1;
                    break;
                }
                out += ch;
                i += 1;
            }
            if (!closed) return { error: 'незакрытая кавычка в значении' };
            const rest = text.slice(i).trim();
            if (rest !== '' && !rest.startsWith('#')) return { error: `лишний текст после значения: ${rest}` };
            return { value: out };
        }
        if (text[0] === "'") {
            let out = '';
            let i = 1;
            let closed = false;
            while (i < text.length) {
                const ch = text[i];
                if (ch === "'" && text[i + 1] === "'") {
                    out += "'";
                    i += 2;
                    continue;
                }
                if (ch === "'") {
                    closed = true;
                    i += 1;
                    break;
                }
                out += ch;
                i += 1;
            }
            if (!closed) return { error: 'незакрытая кавычка в значении' };
            const rest = text.slice(i).trim();
            if (rest !== '' && !rest.startsWith('#')) return { error: `лишний текст после значения: ${rest}` };
            return { value: out };
        }
        const withoutComment = text.replace(/\s+#.*$/, '').trim();
        return { value: withoutComment };
    }

    function splitInlineArray(body) {
        const items = [];
        let current = '';
        let quote = null;
        for (let i = 0; i < body.length; i += 1) {
            const ch = body[i];
            if (quote) {
                current += ch;
                if (ch === quote) quote = null;
                continue;
            }
            if (ch === '"' || ch === "'") {
                quote = ch;
                current += ch;
                continue;
            }
            if (ch === ',') {
                items.push(current.trim());
                current = '';
                continue;
            }
            current += ch;
        }
        if (quote) return { error: 'незакрытая кавычка в массиве ролей' };
        if (current.trim() !== '' || items.length > 0) items.push(current.trim());
        return { items };
    }

    function parseRoles(raw) {
        const text = String(raw == null ? '' : raw).trim();
        if (text === '' || text === 'null' || text === '~') return { value: null };
        if (text[0] === '[') {
            const end = text.lastIndexOf(']');
            if (end === -1) return { error: 'незакрытый массив ролей' };
            const rest = text.slice(end + 1).trim();
            if (rest !== '' && !rest.startsWith('#')) return { error: 'лишний текст после массива ролей' };
            const split = splitInlineArray(text.slice(1, end));
            if (split.error) return split;
            const values = [];
            for (const item of split.items) {
                if (item === '') continue;
                const parsed = parseScalar(item);
                if (parsed.error) return parsed;
                if (parsed.value !== '') values.push(parsed.value);
            }
            return { value: values };
        }
        const parsed = parseScalar(text);
        if (parsed.error) return parsed;
        if (parsed.value === '' || isTodo(parsed.value)) return { value: null };
        const values = parsed.value
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
        return { value: values };
    }

    function parse(raw) {
        if (typeof raw !== 'string') throw new TypeError('ожидался текст файла');
        const bom = raw.charCodeAt(0) === 0xfeff;
        const text = stripBom(raw);
        const eol = detectEol(text);
        const lines = text.replace(/\r\n/g, '\n').split('\n');
        const issues = [];
        const preamble = [];
        const between = [];
        const tail = [];
        const servers = [];
        let version = null;
        let versionSeen = false;
        let serversSeen = false;
        let current = null;
        let currentKeys = null;
        let inTail = false;

        for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index];
            const lineNo = index + 1;
            const trimmed = line.trim();
            const indent = countIndent(line);

            if (line.includes('\t')) {
                issues.push({ line: lineNo, message: 'табы в отступах не поддерживаются' });
            }

            if (trimmed === '') {
                if (inTail) tail.push(line);
                continue;
            }

            if (trimmed.startsWith('#')) {
                if (current) current.extra.push(line);
                else if (inTail) tail.push(line);
                else if (!versionSeen) preamble.push(line);
                else between.push(line);
                continue;
            }

            if (!serversSeen) {
                const versionMatch = line.match(/^version\s*:\s*(.*)$/);
                if (versionMatch) {
                    if (versionSeen) {
                        issues.push({ line: lineNo, message: 'поле version повторяется' });
                        continue;
                    }
                    const parsed = parseScalar(versionMatch[1]);
                    if (parsed.error) issues.push({ line: lineNo, message: parsed.error });
                    const number = Number(parsed.value);
                    version = Number.isFinite(number) ? number : null;
                    versionSeen = true;
                    continue;
                }
                const serversMatch = line.match(/^servers\s*:\s*(.*)$/);
                if (serversMatch) {
                    serversSeen = true;
                    const rest = serversMatch[1].trim();
                    if (rest === '[]') {
                        inTail = false;
                    } else if (rest !== '') {
                        issues.push({ line: lineNo, message: 'список servers должен начинаться с новой строки' });
                    }
                    continue;
                }
                if (versionSeen) between.push(line);
                else preamble.push(line);
                continue;
            }

            if (inTail) {
                tail.push(line);
                continue;
            }

            const itemMatch = line.match(/^(\s*)-\s+(.*)$/);
            if (itemMatch && itemMatch[1].length === 2) {
                const rest = itemMatch[2].trim();
                current = { name: '', roles: null, fields: defaultFields(), extra: [], line: lineNo };
                currentKeys = new Set();
                servers.push(current);
                const nameMatch = rest.match(/^name\s*:\s*(.*)$/);
                if (nameMatch) {
                    const parsed = parseScalar(nameMatch[1]);
                    if (parsed.error) issues.push({ line: lineNo, message: parsed.error });
                    current.name = parsed.value || '';
                    currentKeys.add('name');
                } else if (rest !== '') {
                    current.extra.push(line);
                }
                continue;
            }

            if (!current) {
                if (indent === 0) {
                    inTail = true;
                    tail.push(line);
                } else {
                    issues.push({ line: lineNo, message: 'строка вне записи сервера' });
                }
                continue;
            }

            const kv = line.match(/^\s+([A-Za-z0-9_]+)\s*:\s*(.*)$/);
            if (kv) {
                const yamlKey = kv[1];
                const field = fieldByYaml(yamlKey);
                if (!field) {
                    current.extra.push(line);
                    continue;
                }
                if (currentKeys.has(yamlKey)) {
                    issues.push({ line: lineNo, message: `ключ ${yamlKey} повторяется` });
                    continue;
                }
                currentKeys.add(yamlKey);
                if (field.kind === 'roles') {
                    const parsed = parseRoles(kv[2]);
                    if (parsed.error) issues.push({ line: lineNo, message: parsed.error });
                    current.roles = parsed.value == null ? null : parsed.value;
                } else {
                    const parsed = parseScalar(kv[2]);
                    if (parsed.error) issues.push({ line: lineNo, message: parsed.error });
                    current.fields[field.key] = parsed.value;
                }
                continue;
            }

            if (indent === 0) {
                inTail = true;
                current = null;
                tail.push(line);
                continue;
            }

            current.extra.push(line);
        }

        if (!versionSeen) issues.push({ line: 1, message: 'нет поля version: 1' });
        else if (version !== 1) issues.push({ line: 1, message: 'поддерживается только version: 1' });
        if (!serversSeen) issues.push({ line: lines.length, message: 'нет секции servers:' });

        for (const server of servers) {
            for (const field of FIELDS) {
                if (field.key === 'roles') continue;
                if (typeof server.fields[field.key] !== 'string') server.fields[field.key] = '';
            }
            if (!Array.isArray(server.roles) && server.roles !== null) server.roles = null;
        }

        const seen = new Map();
        const duplicateNames = [];
        for (const server of servers) {
            if (seen.has(server.name)) duplicateNames.push(server.name);
            else seen.set(server.name, true);
        }

        return {
            version: version == null ? 1 : version,
            preamble,
            between,
            servers,
            tail,
            eol,
            bom,
            issues,
            duplicateNames
        };
    }

    function plainScalar(value) {
        const text = String(value);
        if (text === '') return false;
        if (/[\r\n\t]/.test(text)) return false;
        if (/^[\s]|[\s]$/.test(text)) return false;
        if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(text)) return false;
        if (/:\s|#/.test(text)) return false;
        if (/\s#/.test(text)) return false;
        return /^[A-Za-zА-Яа-яЁё0-9_./@+(), -]+$/.test(text);
    }

    function emitScalar(value) {
        const text = String(value == null ? '' : value);
        if (plainScalar(text)) return text;
        return `"${text
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"')
            .replace(/\r/g, '\\r')
            .replace(/\n/g, '\\n')
            .replace(/\t/g, '\\t')}"`;
    }

    function emitRoles(server, field) {
        if (Array.isArray(server.roles)) {
            return `[${server.roles.map((role) => emitScalar(role)).join(', ')}]`;
        }
        return emitScalar(todoFor(field));
    }

    function serialize(doc) {
        if (!doc || !Array.isArray(doc.servers)) throw new Error('нет документа реестра');
        const lines = [];
        const preamble = Array.isArray(doc.preamble) ? doc.preamble : [];
        for (const line of preamble) lines.push(line);
        lines.push(`version: ${doc.version || 1}`);
        for (const line of Array.isArray(doc.between) ? doc.between : []) lines.push(line);
        lines.push('servers:');
        for (const server of doc.servers) {
            lines.push(`  - name: ${emitScalar(server.name || '')}`);
            for (const field of FIELDS) {
                if (field.kind === 'roles') {
                    lines.push(`    ${field.yaml}: ${emitRoles(server, field)}`);
                    continue;
                }
                const raw = server.fields ? server.fields[field.key] : '';
                const value = typeof raw === 'string' && raw.trim() !== '' ? raw : todoFor(field);
                lines.push(`    ${field.yaml}: ${emitScalar(value)}`);
            }
            for (const extra of Array.isArray(server.extra) ? server.extra : []) {
                if (String(extra).trim() !== '') lines.push(extra);
            }
        }
        for (const line of Array.isArray(doc.tail) ? doc.tail : []) {
            if (String(line).trim() !== '' || lines[lines.length - 1] !== '') lines.push(line);
        }
        let out = lines.join('\n').replace(/\n+$/, '');
        out += '\n';
        out = out.replace(/\n/g, doc.eol || '\n');
        return doc.bom ? `\ufeff${out}` : out;
    }

    function isUnknownValue(value) {
        if (value == null) return true;
        const text = String(value).trim();
        return text === '' || isTodo(text);
    }

    function todoCount(server) {
        let count = 0;
        for (const field of FIELDS) {
            if (field.kind === 'roles') {
                if (!Array.isArray(server.roles) || server.roles.length === 0) count += 1;
                continue;
            }
            if (isUnknownValue(server.fields ? server.fields[field.key] : '')) count += 1;
        }
        return count;
    }

    function filledCount(server) {
        return FIELDS.length - todoCount(server);
    }

    return {
        DEFAULT_HEADER,
        createEmptyDoc,
        parse,
        serialize,
        todoCount,
        filledCount,
        isUnknownValue,
        parseScalar,
        emitScalar,
        detectEol
    };
});
