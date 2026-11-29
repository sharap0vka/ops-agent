(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsMarkdownRender = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function inline(text) {
        let out = escapeHtml(text);
        out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
        out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
        out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<span class="md-link" title="$2">$1</span>');
        return out;
    }

    function renderMarkdown(raw) {
        let text = String(raw == null ? '' : raw).replace(/\r\n/g, '\n');
        const out = [];
        const frontmatter = text.match(/^---\n([\s\S]*?)\n---\n?/);
        if (frontmatter) {
            out.push(`<pre class="md-frontmatter">${escapeHtml(frontmatter[1])}</pre>`);
            text = text.slice(frontmatter[0].length);
        }
        const lines = text.split('\n');
        let index = 0;
        while (index < lines.length) {
            const line = lines[index];
            const trimmed = line.trim();
            if (trimmed === '') {
                index += 1;
                continue;
            }
            if (trimmed.startsWith('```')) {
                const lang = trimmed.slice(3).trim();
                const code = [];
                index += 1;
                while (index < lines.length && !lines[index].trim().startsWith('```')) {
                    code.push(lines[index]);
                    index += 1;
                }
                index += 1;
                out.push(
                    `<pre class="md-code"${lang ? ` data-lang="${escapeHtml(lang)}"` : ''}><code>${escapeHtml(code.join('\n'))}</code></pre>`
                );
                continue;
            }
            const heading = trimmed.match(/^(#{1,3})\s+(.*)$/);
            if (heading) {
                const level = heading[1].length;
                out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
                index += 1;
                continue;
            }
            if (/^>\s?/.test(trimmed)) {
                const quote = [];
                while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
                    quote.push(lines[index].trim().replace(/^>\s?/, ''));
                    index += 1;
                }
                out.push(`<blockquote>${quote.map(inline).join('<br>')}</blockquote>`);
                continue;
            }
            if (/^[-*]\s+/.test(trimmed)) {
                const items = [];
                while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
                    items.push(lines[index].trim().replace(/^[-*]\s+/, ''));
                    index += 1;
                }
                out.push(`<ul>${items.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`);
                continue;
            }
            if (/^\d+\.\s+/.test(trimmed)) {
                const items = [];
                while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) {
                    items.push(lines[index].trim().replace(/^\d+\.\s+/, ''));
                    index += 1;
                }
                out.push(`<ol>${items.map((item) => `<li>${inline(item)}</li>`).join('')}</ol>`);
                continue;
            }
            if (/^---+$/.test(trimmed)) {
                out.push('<hr>');
                index += 1;
                continue;
            }
            const paragraph = [trimmed];
            index += 1;
            while (
                index < lines.length &&
                lines[index].trim() !== '' &&
                !/^(#{1,3})\s+/.test(lines[index].trim()) &&
                !/^[-*]\s+/.test(lines[index].trim()) &&
                !/^\d+\.\s+/.test(lines[index].trim()) &&
                !lines[index].trim().startsWith('```') &&
                !/^>\s?/.test(lines[index].trim())
            ) {
                paragraph.push(lines[index].trim());
                index += 1;
            }
            out.push(`<p>${paragraph.map(inline).join('<br>')}</p>`);
        }
        return out.join('\n');
    }

    return { renderMarkdown, escapeHtml };
});
