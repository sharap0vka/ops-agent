(function (root, factory) {
    let api;
    if (typeof module === 'object' && module.exports) api = factory(require('./schema'));
    else api = factory(root.OpsSchema);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsValidate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Schema) {
    'use strict';

    /**
     * Проверка сервера перед сохранением.
     * Возвращает список {field, message}; пустой список — всё хорошо.
     */

    const { FIELDS, ROLES, MYSQL_VERSIONS, isTodo, normalizeLogs, fieldVisible } = Schema;

    const SECRET_PATTERNS = [
        /password\s*[:=]/i,
        /\bpasswd\b/i,
        /BEGIN [A-Z ]*PRIVATE KEY/i,
        /\btoken\s*=/i,
        /api[_-]?key\s*[:=]/i
    ];

    const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

    function normalize(value) {
        return String(value == null ? '' : value)
            .trim()
            .replace(/^`+|`+$/g, '')
            .trim();
    }

    function isTodoValue(value) {
        return /^TODO\(user\)/i.test(normalize(value));
    }

    function isUnknown(value) {
        if (value == null) return true;
        if (Array.isArray(value)) return value.length === 0;
        const text = String(value).trim();
        return text === '' || isTodoValue(text);
    }

    function secretIn(value) {
        return SECRET_PATTERNS.some((pattern) => pattern.test(value));
    }

    function validateServer(server, allServers, originalName) {
        const errors = [];
        const fields = server.fields || {};
        const name = String(server.name || '').trim();
        const roles = Array.isArray(server.roles) ? server.roles : null;
        // Скрытое по роли поле не спрашивается в форме — его формат тоже не проверяем,
        // иначе сохранение падало бы на данных, которых пользователь не видит.
        const visible = (fieldKey) => {
            const field = FIELDS.find((item) => item.key === fieldKey);
            return !field || fieldVisible(field, roles);
        };

        if (name === '') {
            errors.push({ field: 'name', message: 'Имя сервера обязательно' });
        } else if (!NAME_RE.test(name)) {
            errors.push({
                field: 'name',
                message: 'В имени допустимы латиница, цифры, точка, дефис и подчёркивание'
            });
        } else {
            const duplicate = (allServers || []).some(
                (other) => other.name === name && other.name !== originalName
            );
            if (duplicate) errors.push({ field: 'name', message: 'Сервер с таким именем уже есть в реестре' });
        }

        if (server.roles != null && !Array.isArray(server.roles)) {
            errors.push({ field: 'roles', message: 'Роли должны быть списком' });
        } else if (Array.isArray(server.roles)) {
            if (server.roles.length === 0) {
                errors.push({ field: 'roles', message: 'Укажите роль или отметьте поле как неизвестное' });
            }
            const seen = new Set();
            for (const role of server.roles) {
                const value = normalize(role);
                if (!ROLES.includes(value)) {
                    errors.push({
                        field: 'roles',
                        message: `Роль «${value}» не из словаря: ${ROLES.join(', ')}`
                    });
                } else if (seen.has(value)) {
                    errors.push({ field: 'roles', message: `Роль «${value}» указана дважды` });
                }
                seen.add(value);
            }
        }

        const modPhp = normalize(fields.modPhp);
        if (!isUnknown(modPhp) && !/^(да|нет)$/i.test(modPhp)) {
            errors.push({ field: 'modPhp', message: 'Допустимо «да», «нет» или TODO(user)' });
        }

        const performanceSchema = normalize(fields.performanceSchema);
        if (visible('performanceSchema') && !isUnknown(performanceSchema) && !/^(on|off)$/i.test(performanceSchema)) {
            errors.push({ field: 'performanceSchema', message: 'Допустимо «ON», «OFF» или TODO(user)' });
        }

        const version = normalize(fields.mysqlVersion);
        if (
            visible('mysqlVersion') &&
            !isUnknown(version) &&
            !MYSQL_VERSIONS.some((item) => version === item || version.startsWith(`${item}.`))
        ) {
            errors.push({ field: 'mysqlVersion', message: 'Допустимы 5.7, 8.0, 8.4 (или TODO(user))' });
        }

        const sshPort = normalize(fields.sshPort);
        if (!isUnknown(sshPort)) {
            const port = Number(sshPort);
            if (!/^\d{1,5}$/.test(sshPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
                errors.push({ field: 'sshPort', message: 'SSH-порт — целое число от 1 до 65535' });
            }
        }

        const siteUrl = normalize(fields.siteUrl);
        if (visible('siteUrl') && !isUnknown(siteUrl)) {
            let valid = false;
            try {
                const parsed = new URL(siteUrl);
                valid = (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname !== '';
            } catch {
                valid = false;
            }
            if (!valid) {
                errors.push({ field: 'siteUrl', message: 'URL сайта — полный адрес с http:// или https://' });
            }
        }

        const logs = normalizeLogs(fields.extraLogs);
        for (const item of logs) {
            if (item.label === '' || item.path === '') {
                errors.push({ field: 'extraLogs', message: 'У каждого дополнительного лога нужны название и путь' });
                break;
            }
            if (secretIn(`${item.label} ${item.path}`)) {
                errors.push({ field: 'extraLogs', message: 'Похоже на секрет: пароли, ключи и токены в реестр не записываются' });
                break;
            }
        }

        for (const field of FIELDS) {
            if (field.kind === 'roles' || field.kind === 'logs') continue;
            const value = normalize(fields[field.key]);
            if (value === '' || isTodoValue(value)) continue;
            if (secretIn(value)) {
                errors.push({
                    field: field.key,
                    message: 'Похоже на секрет: пароли, ключи и токены в реестр не записываются'
                });
            }
        }

        return errors;
    }

    function flattenNotes(value) {
        return String(value == null ? '' : value)
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .join('; ');
    }

    function applyTodo(server, fieldKey) {
        const field = FIELDS.find((item) => item.key === fieldKey);
        if (!field) return server;
        if (field.kind === 'roles') server.roles = null;
        else if (field.kind === 'logs') server.fields[field.key] = [];
        else server.fields[field.key] = Schema.todoFor(field);
        return server;
    }

    return {
        validateServer,
        isUnknown,
        isTodoValue,
        normalize,
        flattenNotes,
        applyTodo,
        SECRET_PATTERNS
    };
});
