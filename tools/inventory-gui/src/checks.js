(function (root, factory) {
    let api;
    if (typeof module === 'object' && module.exports) {
        api = factory(require('./yaml'), require('./schema'), require('./validate'));
    } else {
        api = factory(root.OpsYaml, root.OpsSchema, root.OpsValidate);
    }
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsChecks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Yaml, Schema, Validate) {
    'use strict';

    const PLAYBOOK_SECTIONS = [
        'Цель и когда применять',
        'Пороги',
        'Входные параметры',
        'Шаги',
        'Что считать аномалией',
        'Интерпретация и гипотезы',
        'Формат отчёта',
        'Запреты и ограничения'
    ];

    const RULES_SECTIONS = [
        'Роль и режим',
        'Запреты',
        'Разрешённые команды',
        'Порядок работы',
        'Доказательность',
        'Отчёт',
        'Данные и секреты'
    ];

    const TEMPLATE_KEYS = ['date', 'server', 'scenario', 'period', 'status', 'tags'];
    const TEMPLATE_SECTIONS = [
        'Краткий итог',
        'Факты',
        'Гипотезы',
        'Рекомендации для человека',
        'Доказательства',
        'Ограничения'
    ];

    function lineOf(text, needle) {
        const index = String(text || '').indexOf(needle);
        if (index === -1) return 1;
        return String(text).slice(0, index).split(/\r?\n/).length;
    }

    function issue(severity, file, line, message, target) {
        return { severity, file, line: line || 1, message, target: target || null };
    }

    function checkInventory(files, issues) {
        const text = files['servers/inventory.yaml'];
        if (typeof text !== 'string') {
            issues.push(issue('error', 'servers/inventory.yaml', 1, 'файл реестра не найден'));
            return null;
        }
        const doc = Yaml.parse(text);
        for (const problem of doc.issues) {
            issues.push(issue('error', 'servers/inventory.yaml', problem.line, problem.message));
        }
        if (doc.duplicateNames.length > 0) {
            for (const name of doc.duplicateNames) {
                issues.push(
                    issue('error', 'servers/inventory.yaml', lineOf(text, `- name: ${name}`), `имя сервера повторяется: ${name}`)
                );
            }
        }
        for (const server of doc.servers) {
            for (const error of Validate.validateServer(server, doc.servers, server.name)) {
                issues.push(
                    issue('error', 'servers/inventory.yaml', server.line || 1, `${server.name || 'без имени'}: ${error.message}`, {
                        kind: 'server',
                        name: server.name
                    })
                );
            }
            const todos = Yaml.todoCount(server);
            if (todos > 0) {
                issues.push(
                    issue('info', 'servers/inventory.yaml', server.line || 1, `${server.name}: ${todos} полей TODO`, {
                        kind: 'server',
                        name: server.name
                    })
                );
            }
        }
        return doc;
    }

    function checkStaleLinks(files, issues) {
        for (const [rel, text] of Object.entries(files)) {
            if (typeof text !== 'string') continue;
            const lines = text.split(/\r?\n/);
            for (let index = 0; index < lines.length; index += 1) {
                if (lines[index].includes('servers/inventory.md')) {
                    issues.push(
                        issue('error', rel, index + 1, 'устаревшая ссылка на servers/inventory.md; актуальный файл — inventory.yaml', {
                            kind: 'doc',
                            rel
                        })
                    );
                }
            }
        }
    }

    function checkSections(rel, text, sections, issues, kind) {
        for (const section of sections) {
            if (!String(text).includes(section)) {
                issues.push(
                    issue('error', rel, 1, `нет обязательного раздела «${section}»`, { kind: 'doc', rel })
                );
            }
        }
    }

    function checkInstructions(files, issues) {
        const rules = files['RULES.md'];
        if (typeof rules !== 'string') {
            issues.push(issue('warning', 'RULES.md', 1, 'файл правил не найден'));
        } else {
            checkSections('RULES.md', rules, RULES_SECTIONS, issues);
            if (!rules.includes('servers/inventory.yaml')) {
                issues.push(issue('warning', 'RULES.md', 1, 'правила не ссылаются на servers/inventory.yaml'));
            }
        }
        const agents = files['AGENTS.md'];
        if (typeof agents !== 'string') {
            issues.push(issue('warning', 'AGENTS.md', 1, 'указатель AGENTS.md не найден'));
        } else if (!agents.includes('RULES.md')) {
            issues.push(issue('error', 'AGENTS.md', 1, 'указатель не ссылается на RULES.md'));
        }
    }

    function checkPlaybooks(files, issues) {
        const entries = Object.entries(files).filter(([rel]) => rel.startsWith('playbooks/') && rel.endsWith('.md'));
        if (entries.length === 0) {
            issues.push(issue('warning', 'playbooks/', 1, 'в каталоге нет плейбуков'));
        }
        for (const [rel, text] of entries) {
            checkSections(rel, text, PLAYBOOK_SECTIONS, issues);
            if (!text.includes('templates/report.md')) {
                issues.push(issue('warning', rel, 1, 'плейбук не ссылается на templates/report.md', { kind: 'doc', rel }));
            }
        }
    }

    function checkTemplate(files, issues) {
        const entries = Object.entries(files).filter(([rel]) => rel.startsWith('templates/') && rel.endsWith('.md'));
        if (entries.length === 0) {
            issues.push(issue('warning', 'templates/', 1, 'в каталоге нет шаблонов'));
            return;
        }
        const report = files['templates/report.md'];
        if (typeof report !== 'string') return;
        const frontmatter = report.match(/^---\n([\s\S]*?)\n---/);
        if (!frontmatter) {
            issues.push(issue('error', 'templates/report.md', 1, 'нет frontmatter'));
        } else {
            for (const key of TEMPLATE_KEYS) {
                if (!new RegExp(`^${key}:`, 'm').test(frontmatter[1])) {
                    issues.push(issue('error', 'templates/report.md', 1, `во frontmatter нет ключа ${key}`));
                }
            }
        }
        checkSections('templates/report.md', report, TEMPLATE_SECTIONS, issues);
    }

    function checkScripts(files, scripts, issues) {
        if (!Array.isArray(scripts) || scripts.length === 0) return;
        const known = new Set(scripts);
        for (const [rel, text] of Object.entries(files)) {
            if (typeof text !== 'string') continue;
            const matches = String(text).match(/scripts\/[A-Za-z0-9._/-]+\.[A-Za-z0-9]+/g) || [];
            for (const ref of matches) {
                if (!known.has(ref)) {
                    issues.push(
                        issue('warning', rel, lineOf(text, ref), `ссылка на несуществующий скрипт: ${ref}`, {
                            kind: 'doc',
                            rel
                        })
                    );
                }
            }
        }
    }

    function summarize(issues) {
        return {
            errors: issues.filter((item) => item.severity === 'error').length,
            warnings: issues.filter((item) => item.severity === 'warning').length,
            infos: issues.filter((item) => item.severity === 'info').length
        };
    }

    function runChecks(catalog) {
        const files = (catalog && catalog.files) || {};
        const scripts = (catalog && catalog.scripts) || [];
        const issues = [];
        checkInventory(files, issues);
        checkStaleLinks(files, issues);
        checkInstructions(files, issues);
        checkPlaybooks(files, issues);
        checkTemplate(files, issues);
        checkScripts(files, scripts, issues);
        const summary = summarize(issues);
        return { issues, summary };
    }

    return {
        runChecks,
        summarize,
        PLAYBOOK_SECTIONS,
        RULES_SECTIONS,
        TEMPLATE_KEYS,
        TEMPLATE_SECTIONS
    };
});
