(function (root, factory) {
    let api;
    if (typeof module === 'object' && module.exports) api = factory(require('./schema'));
    else api = factory(root.OpsSchema);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsMarkdown = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema) {
    'use strict';

    /**
     * Разбор и сборка inventory.md.
     * Гарантия: всё, что выше секции "## Серверы" и ниже неё, возвращается как есть.
     */

    const { FIELDS, isTodo } = Schema;

    const SECTION_RE = /^##\s+Серверы\s*$/;
    const SERVER_RE = /^###\s+(.+?)\s*$/;
    const LABELS_DESC = [...FIELDS].sort((a, b) => b.label.length - a.label.length);

    function detectEol(text) {
        return /\r\n/.test(text) ? '\r\n' : '\n';
    }

    function matchField(line) {
        for (const field of LABELS_DESC) {
            const prefix = `- ${field.label}:`;
            if (line.startsWith(prefix)) {
                return { key: field.key, value: line.slice(prefix.length).trim() };
            }
        }
        return null;
    }

    function parse(raw) {
        if (typeof raw !== 'string') throw new TypeError('ожидался текст файла');

        const bom = raw.charCodeAt(0) === 0xfeff;
        const text = bom ? raw.slice(1) : raw;
        const eol = detectEol(text);
        const normalized = text.replace(/\r\n/g, '\n');
        const lines = normalized.split('\n');
        const endsWithNewline = normalized.endsWith('\n');

        const sectionIdx = lines.findIndex((line) => SECTION_RE.test(line));
        if (sectionIdx === -1) {
            return {
                bom,
                eol,
                missingSection: true,
                head: normalized,
                tail: '',
                servers: [],
                duplicateNames: [],
                outerServers: []
            };
        }

        const head = lines.slice(0, sectionIdx + 1).join('\n');
        const outerServers = lines
            .slice(0, sectionIdx)
            .filter((line) => /^###\s+/.test(line))
            .map((line) => line.replace(/^###\s+/, '').trim())
            .filter((name) => name !== '' && name !== '<имя сервера>');

        let endIdx = lines.length;
        for (let i = sectionIdx + 1; i < lines.length; i += 1) {
            if (/^##\s+/.test(lines[i])) {
                endIdx = i;
                break;
            }
        }

        const sectionLines = lines.slice(sectionIdx + 1, endIdx);
        const tail = lines.slice(endIdx).join('\n');

        const servers = [];
        const strayLines = [];
        let current = null;

        for (const line of sectionLines) {
            const serverMatch = line.match(SERVER_RE);
            if (serverMatch) {
                if (current) servers.push(current);
                current = { name: serverMatch[1], fields: {}, extraLines: [] };
                continue;
            }
            if (!current) {
                if (line.trim() !== '') strayLines.push(line);
                continue;
            }
            const matched = matchField(line);
            if (matched) current.fields[matched.key] = matched.value;
            else current.extraLines.push(line);
        }
        if (current) servers.push(current);

        for (const server of servers) {
            while (server.extraLines.length > 0 && server.extraLines[server.extraLines.length - 1].trim() === '') {
                server.extraLines.pop();
            }
        }

        const seen = new Map();
        const duplicateNames = [];
        for (const server of servers) {
            if (seen.has(server.name)) duplicateNames.push(server.name);
            else seen.set(server.name, true);
        }

        return { bom, eol, missingSection: false, head, tail, servers, duplicateNames, outerServers, endsWithNewline, strayLines };
    }

    function serialize(doc) {
        if (!doc || doc.missingSection) {
            throw new Error('в файле нет секции "## Серверы" — сохранять нечего');
        }

        const parts = [doc.head];
        for (const server of doc.servers) {
            parts.push('');
            parts.push(`### ${server.name}`);
            for (const field of FIELDS) {
                const raw = (server.fields || {})[field.key];
                const value = typeof raw === 'string' ? raw.trim() : '';
                parts.push(value === '' ? `- ${field.label}:` : `- ${field.label}: ${value}`);
            }
            for (const extra of server.extraLines || []) {
                parts.push(extra);
            }
        }

        let out = parts.join('\n').replace(/\n+$/, '');

        if (doc.tail) {
            out += `\n\n${doc.tail.replace(/^\n+/, '')}`;
        } else if (doc.endsWithNewline) {
            out += '\n';
        }

        out = out.replace(/\n/g, doc.eol || '\n');
        return doc.bom ? `\ufeff${out}` : out;
    }

    function todoCount(server) {
        return FIELDS.filter((field) => {
            const raw = (server.fields || {})[field.key] || '';
            const value = String(raw).trim().replace(/^`+|`+$/g, '').trim();
            return value === '' || isTodo(value);
        }).length;
    }

    return { parse, serialize, todoCount, detectEol };
});
