(function (root, factory) {
    let api;
    if (typeof module === 'object' && module.exports) {
        api = factory(require('./schema'), require('./markdown'), require('./yaml'));
    } else {
        api = factory(root.OpsSchema, root.OpsLegacyMarkdown, root.OpsYaml);
    }
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsLegacy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema, Markdown, Yaml) {
    'use strict';

    const { FIELDS, isTodo, todoFor, defaultFields, splitSsh } = Schema;

    function stripTicks(value) {
        return Markdown.stripTicks(value);
    }

    function convertServer(legacy) {
        const fields = defaultFields();
        const rolesRaw = stripTicks(legacy.fields.roles);
        let roles = null;
        if (rolesRaw !== '' && !isTodo(rolesRaw)) {
            roles = rolesRaw
                .split(',')
                .map((role) => role.trim())
                .filter(Boolean);
        }

        const server = {
            name: legacy.name,
            roles,
            fields,
            extra: []
        };

        for (const field of FIELDS) {
            if (field.key === 'roles') continue;
            if (field.kind === 'logs') {
                fields[field.key] = [];
                continue;
            }
            const raw = legacy.fields[field.key];
            if (raw === undefined) {
                fields[field.key] = todoFor(field);
                continue;
            }
            const value = stripTicks(raw);
            if (value === '' || isTodo(value)) fields[field.key] = todoFor(field);
            else fields[field.key] = value;
        }

        if (legacy.fields.ssh !== undefined) {
            Object.assign(fields, splitSsh(stripTicks(legacy.fields.ssh)));
        }

        for (const line of legacy.extraLines || []) {
            const text = String(line).trim().replace(/^-\s+/, '');
            if (text !== '') server.extra.push(`    # ${text.replace(/^#+\s*/, '')}`);
        }

        return server;
    }

    function convert(text) {
        const parsed = Markdown.parse(text);
        const servers = parsed.servers.map(convertServer);
        const doc = {
            version: 1,
            preamble: [...Yaml.DEFAULT_HEADER],
            between: [],
            servers,
            tail: [],
            eol: '\n',
            bom: false
        };
        return {
            doc,
            text: Yaml.serialize(doc),
            issues: parsed.issues || [],
            missingSection: Boolean(parsed.missingSection),
            outerServers: parsed.outerServers || [],
            duplicateNames: parsed.duplicateNames || []
        };
    }

    return { convert, convertServer };
});
