(function (root) {
    "use strict";

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
        })[character]);
    }

    function renderInline(value) {
        return escapeHtml(value)
            .replace(/`([^`]+)`/g, "<code>$1</code>")
            .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
            .replace(/__(.+?)__/g, "<strong>$1</strong>")
            .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
            .replace(/(^|[^_])_([^_\n]+)_/g, "$1<em>$2</em>");
    }

    function render(markdown) {
        const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
        const blocks = [];
        let paragraph = [];
        let list = null;
        let table = [];
        let codeFence = null;
        let codeLines = [];
        const flushParagraph = () => {
            if (paragraph.length) blocks.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
            paragraph = [];
        };
        const flushList = () => {
            if (list) blocks.push(`<${list.type}>${list.items.map(item => `<li>${renderInline(item)}</li>`).join("")}</${list.type}>`);
            list = null;
        };
        const flushTable = () => {
            if (!table.length) return;
            const rows = table.filter(row => !/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(row));
            const cells = row => row.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
            const heading = cells(rows.shift() || "");
            const body = rows.map(row => `<tr>${cells(row).map(cell => `<td>${renderInline(cell)}</td>`).join("")}</tr>`).join("");
            blocks.push(`<div class="markdown-table-scroll"><table><thead><tr>${heading.map(cell => `<th scope="col">${renderInline(cell)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`);
            table = [];
        };

        for (const line of lines) {
            const trimmed = line.trim();
            const fence = trimmed.match(/^(`{3,}|~{3,})\s*([\w-]*)\s*$/);
            if (codeFence) {
                if (fence && fence[1][0] === codeFence.character && fence[1].length >= codeFence.length) {
                    blocks.push(`<pre class="markdown-code-scroll"><code${codeFence.language ? ` class="language-${codeFence.language}"` : ""}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
                    codeFence = null;
                    codeLines = [];
                } else {
                    codeLines.push(line);
                }
                continue;
            }
            if (fence) {
                flushParagraph(); flushList(); flushTable();
                codeFence = { character: fence[1][0], length: fence[1].length, language: fence[2] };
                continue;
            }
            const heading = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
            const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
            const numbered = trimmed.match(/^\d+[.)]\s+(.+)$/);
            if (trimmed.includes("|") && /^\|?.+\|.+\|?$/.test(trimmed)) {
                flushParagraph(); flushList(); table.push(trimmed); continue;
            }
            flushTable();
            if (heading) {
                flushParagraph(); flushList();
                const level = heading[1].length;
                blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
            } else if (/^(---+|\*\*\*+|___+)$/.test(trimmed)) {
                flushParagraph(); flushList(); blocks.push("<hr>");
            } else if (bullet || numbered) {
                flushParagraph();
                const type = bullet ? "ul" : "ol";
                const item = (bullet || numbered)[1];
                if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
                list.items.push(item);
            } else if (!trimmed) {
                flushParagraph(); flushList();
            } else {
                flushList(); paragraph.push(trimmed);
            }
        }
        if (codeFence) blocks.push(`<pre class="markdown-code-scroll"><code${codeFence.language ? ` class="language-${codeFence.language}"` : ""}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        flushTable(); flushParagraph(); flushList();
        return blocks.join("\n");
    }

    root.IntelliSEMarkdown = Object.freeze({ render, escapeHtml });
})(typeof window === "undefined" ? globalThis : window);
