// Claw Agent - Markdown 渲染器
// 纯函数实现，不依赖 ClawAgent 实例

// Markdown 渲染入口：整体转义一次，后续解析都在转义文本上进行，
// 因此拼接自产标签是安全的，无需再对片段做二次转义。
export function renderContent(content) {
    return renderBlocks(escapeHtml(String(content ?? '')).split('\n'));
}

// 块级解析：标题、围栏代码块、引用、列表、表格、分隔线、段落
function renderBlocks(lines) {
    const out = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        // 空行只作块分隔
        if (!line.trim()) {
            i++;
            continue;
        }

        // 围栏代码块；未闭合时也按代码块收尾，兼容流式输出的中间态
        const fence = line.match(/^\s*```+\s*([\w+#.-]*)\s*$/);
        if (fence) {
            const lang = fence[1];
            const code = [];
            i++;
            while (i < lines.length && !/^\s*```+\s*$/.test(lines[i])) {
                code.push(lines[i]);
                i++;
            }
            if (i < lines.length) i++;
            out.push(`<pre${lang ? ` data-lang="${lang}"` : ''}><code>${code.join('\n')}</code></pre>`);
            continue;
        }

        // 标题
        const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (heading) {
            const level = heading[1].length;
            out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
            i++;
            continue;
        }

        // 分隔线
        if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
            out.push('<hr>');
            i++;
            continue;
        }

        // 引用：连续的 &gt; 行整体递归（> 在转义后写作 &gt;）
        if (/^\s*&gt;/.test(line)) {
            const inner = [];
            while (i < lines.length && /^\s*&gt;/.test(lines[i])) {
                inner.push(lines[i].replace(/^\s*&gt;\s?/, ''));
                i++;
            }
            out.push(`<blockquote>${renderBlocks(inner)}</blockquote>`);
            continue;
        }

        // 表格：表头行 + 分隔行
        if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(lines[i + 1])) {
            const [html, next] = renderTable(lines, i);
            out.push(html);
            i = next;
            continue;
        }

        // 列表
        if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
            const [html, next] = renderList(lines, i);
            out.push(html);
            i = next;
            continue;
        }

        // 段落：吃到空行或下一个块起点；段内换行保留为 <br>
        const para = [];
        while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
            para.push(lines[i]);
            i++;
        }
        if (!para.length) {
            // 兜底，避免任何情况下不推进游标
            para.push(lines[i]);
            i++;
        }
        out.push(`<p>${para.map(l => renderInline(l)).join('<br>')}</p>`);
    }

    return out.join('');
}

// 段落中途遇到这些行时收尾，交由下一轮块级分支处理；
// 表格需要前瞻下一行是否为分隔行
function isBlockStart(lines, i) {
    const line = lines[i];
    return /^\s*```/.test(line)
        || /^#{1,6}\s+/.test(line)
        || /^\s*([-*_])\s*(\1\s*){2,}$/.test(line)
        || /^\s*&gt;/.test(line)
        || /^\s*([-*+]|\d+[.)])\s+/.test(line)
        || (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(lines[i + 1]));
}

function renderTable(lines, start) {
    const split = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    const head = split(lines[start]);
    const align = split(lines[start + 1]).map(c => {
        const left = c.startsWith(':');
        const right = c.endsWith(':');
        if (left && right) return 'center';
        if (right) return 'right';
        if (left) return 'left';
        return '';
    });
    const attr = (n) => (align[n] ? ` style="text-align:${align[n]}"` : '');

    let i = start + 2;
    const rows = [];
    while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(split(lines[i]));
        i++;
    }

    const th = head.map((c, n) => `<th${attr(n)}>${renderInline(c)}</th>`).join('');
    const tbody = rows
        .map(r => `<tr>${r.map((c, n) => `<td${attr(n)}>${renderInline(c)}</td>`).join('')}</tr>`)
        .join('');

    return [`<table><thead><tr>${th}</tr></thead><tbody>${tbody}</tbody></table>`, i];
}

function renderList(lines, start) {
    const items = [];
    let i = start;

    while (i < lines.length) {
        const m = lines[i].match(/^([ \t]*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!m) {
            // 缩进的非空行是上一项的续行
            if (items.length && lines[i].trim() && /^\s{2,}/.test(lines[i])) {
                items[items.length - 1].text.push(lines[i].trim());
                i++;
                continue;
            }
            break;
        }
        const item = {
            indent: m[1].replace(/\t/g, '    ').length,
            ordered: /\d/.test(m[2]),
            text: [m[3]]
        };
        const prev = items[items.length - 1];
        // 同层标记类型变化视为新列表，交由下一轮块级解析重新开表
        if (prev && prev.ordered !== item.ordered && item.indent === prev.indent) break;

        items.push(item);
        i++;
    }

    return [buildList(items, 0, items[0].indent)[0], i];
}

// 按缩进递归成嵌套列表，返回 [html, 下一个未消费项的下标]
function buildList(items, start, indent) {
    const ordered = items[start].ordered;
    const tag = ordered ? 'ol' : 'ul';
    let html = `<${tag}>`;
    let i = start;

    while (i < items.length && items[i].indent >= indent) {
        const item = items[i];
        i++;

        let body = item.text.map(t => renderInline(t)).join('<br>');
        let cls = '';

        // 任务列表：- [ ] / - [x]
        if (!ordered) {
            const task = body.match(/^\[([ xX])\]\s?/);
            if (task) {
                body = `<input type="checkbox" disabled${task[1].toLowerCase() === 'x' ? ' checked' : ''}> ${body.slice(task[0].length)}`;
                cls = ' class="task-item"';
            }
        }

        html += `<li${cls}>${body}`;
        if (i < items.length && items[i].indent > indent) {
            const [sub, next] = buildList(items, i, items[i].indent);
            html += sub;
            i = next;
        }
        html += '</li>';
    }

    return [`${html}</${tag}>`, i];
}

function renderInline(text) {
    // 代码与链接先生成标签并抽成占位：代码内容保持字面量，
    // 链接属性也不会被强调规则二次处理（如 _blank 被当成斜体）
    const snippets = [];
    const hold = (html) => {
        snippets.push(html);
        return `\u0000${snippets.length - 1}\u0000`;
    };
    const link = (label, url) =>
        hold(`<a href="${safeUrl(url)}" target="_blank" rel="noopener noreferrer">${applyEmphasis(label)}</a>`);

    let out = text.replace(/`([^`]+)`/g, (match, code) => hold(`<code>${code}</code>`));

    // 图片降级为链接：正文里的外链图片会发起第三方请求，不主动渲染
    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (match, alt, url) => link(alt || url, url));
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, url) => link(label, url));
    out = applyEmphasis(out);

    return out
        .replace(/\u0000(\d+)\u0000/g, (match, n) => snippets[n])
        .replace(/\u0000/g, '');
}

function applyEmphasis(text) {
    return text
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/__([^_]+)__/g, '<strong>$1</strong>')
        .replace(/~~([^~]+)~~/g, '<del>$1</del>')
        .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
        .replace(/(^|[^\w_])_([^_\s][^_]*?)_/g, '$1<em>$2</em>');
}

// 只放行 http/https/mailto/tel 与站内相对地址，挡住 javascript: 之类的伪协议。
// 转义不处理引号，属性值内的引号必须自行编码，否则能脱离 href 属性。
function safeUrl(url) {
    const trimmed = url.trim();
    if (!/^(https?:|mailto:|tel:|\/|#)/i.test(trimmed)) return '#';
    return trimmed.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
