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

    const { FIELDS, ROLES } = Schema;

    const SECRET_PATTERNS = [
        /password\s*[:=]/i,
        /\bpasswd\b/i,
        /BEGIN [A-Z ]*PRIVATE KEY/i,
        /\btoken\s*=/i,
        /api[_-]?key\s*[:=]/i
    ];

    const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
    const VERSION_RE = /(^|\b)(5\.7|8\.0)\b/;

    function normalize(value) {
        return String(value == null ? '' : value).trim().replace(/^`+|`+$/g, '').trim();
    }

    function isTodoValue(value) {
        return /^TODO\(user\)/i.test(normalize(value));
    }

    function isUnknown(value) {
        const v = String(value == null ? '' : value).trim();
        return v === '' || isTodoValue(v);
    }

    function validateServer(server, allServers, originalName) {
        const errors = [];
        const fields = server.fields || {};
        const name = String(server.name || '').trim();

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

        const rolesRaw = normalize(fields.roles);
        if (!isUnknown(rolesRaw)) {
            const roles = rolesRaw
                .split(',')
                .map((role) => role.trim())
                .filter(Boolean);
            if (roles.length === 0) {
                errors.push({ field: 'roles', message: 'Укажите роль из словаря или отметьте поле как неизвестное' });
            }
            for (const role of roles) {
                if (!ROLES.includes(role)) {
                    errors.push({
                        field: 'roles',
                        message: `Роль «${role}» не из словаря: ${ROLES.join(', ')}`
                    });
                }
            }
        }

        const modPhp = normalize(fields.modPhp);
        if (!isUnknown(modPhp) && !/^(да|нет)$/i.test(modPhp)) {
            errors.push({ field: 'modPhp', message: 'Допустимо «да», «нет» или TODO(user)' });
        }

        const performanceSchema = normalize(fields.performanceSchema);
        if (!isUnknown(performanceSchema) && !/^(on|off)$/i.test(performanceSchema)) {
            errors.push({ field: 'performanceSchema', message: 'Допустимо «ON», «OFF» или TODO(user)' });
        }

        const version = normalize(fields.mysqlVersion);
        if (!isUnknown(version) && !VERSION_RE.test(version)) {
            errors.push({ field: 'mysqlVersion', message: 'Укажите версию 5.7 или 8.0 (или TODO(user))' });
        }

        for (const field of FIELDS) {
            const value = normalize(fields[field.key]);
            if (value === '' || isTodoValue(value)) continue;
            for (const pattern of SECRET_PATTERNS) {
                if (pattern.test(value)) {
                    errors.push({
                        field: field.key,
                        message: 'Похоже на секрет: пароли, ключи и токены в реестр не записываются'
                    });
                    break;
                }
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

    return { validateServer, isUnknown, isTodoValue, normalize, flattenNotes };
});
