/**
 * Converts an HTML string into mite-compatible h() syntax.
 *
 * The input may contain `${...}` template expressions (e.g. list rendering).
 * Those expressions are extracted before serialization so they survive intact,
 * and any backtick HTML strings inside them are recursively transpiled to h().
 *
 * NOTE: we deliberately do NOT use DOMParser here. Per the HTML5 spec, any
 * non-whitespace content that is a direct child of <table>/<thead>/<tbody>
 * (i.e. not inside a cell) gets "foster-parented" — moved in front of the
 * table. That silently relocates `${...}` expressions that live between rows
 * (the common list-rendering pattern), so we use a small tolerant parser of
 * our own that keeps every node exactly where it was written.
 */

const EXPR_TOKEN = '__MITE_EXPR_';

// Tags that mite renders fine but that have no distinct cell semantics in the
// expected output style — mapped to their plain equivalents.
const TAG_ALIASES = { th: 'td' };

const VOID_TAGS = new Set([
    'area','base','br','col','embed','hr','img','input',
    'link','meta','param','source','track','wbr'
]);

// Tags that are implicitly closed when another one of these starts.
const IMPLIED_CLOSES = {
    li: ['li'],
    td: ['td', 'th'],
    th: ['td', 'th'],
    tr: ['tr', 'td', 'th'],
    p: ['p']
};

/**
 * Replaces every `${...}` in the source with a placeholder token so it
 * survives serialization. The (transpiled) expression source is pushed into `code`.
 */
function extractExpressions(source, code) {
    let out = '';
    let i = 0;

    while (i < source.length) {
        if (source[i] === '$' && source[i + 1] === '{') {
            // Walk to the matching closing brace (handles nested { } in callbacks)
            let depth = 1;
            let j = i + 2;
            while (j < source.length && depth > 0) {
                if (source[j] === '{') depth++;
                else if (source[j] === '}') depth--;
                j++;
            }
            const expr = source.slice(i + 2, j - 1).trim();
            code.push(transpileExpression(expr));
            out += `${EXPR_TOKEN}${code.length - 1}__`;
            i = j;
        } else {
            out += source[i];
            i++;
        }
    }

    return out;
}

/**
 * Inside a JS expression, convert backtick strings that contain HTML into h() calls.
 * Non-HTML template literals are left untouched.
 */
function transpileExpression(expr) {
    const re = /`([^`]*)`/g;
    let out = '';
    let last = 0;
    let m;

    while ((m = re.exec(expr))) {
        out += expr.slice(last, m.index);
        if (/<[a-zA-Z]/.test(m[1])) {
            const code = htmlToHCore(m[1]);
            // Align continuation lines with the column of the original backtick
            const before = expr.slice(0, m.index);
            const col = m.index - before.lastIndexOf('\n') - 1;
            out += code.split('\n').map((line, i) => i === 0 ? line : ' '.repeat(col) + line).join('\n');
        } else {
            out += m[0];
        }
        last = re.lastIndex;
    }

    return out + expr.slice(last);
}

/** Escape a literal slice for use inside a template literal. */
const escapeTemplate = (s) => s
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$(?=\{)/g, '\\$');

/**
 * Minimal, tolerant HTML parser. Returns a tree of plain objects:
 *   { tag, attrs: [{name, value}], children: [...] }
 *   { text: '...' }
 * Unlike DOMParser it never moves nodes around — content that the HTML5 spec
 * would foster-parent (e.g. an expression between <tbody> rows) stays put.
 */
function parseHTML(source) {
    const roots = [];
    const stack = [];
    let i = 0;
    const n = source.length;

    const parentChildren = () => stack.length ? stack[stack.length - 1].children : roots;

    while (i < n) {
        if (source[i] !== '<') {
            // Plain text run — everything up to the next "<"
            let j = i;
            while (j < n && source[j] !== '<') j++;
            const text = source.slice(i, j);
            if (text) parentChildren().push({ text });
            i = j;
            continue;
        }

        // Comment or doctype — skip
        if (source.startsWith('<!--', i) || source[i + 1] === '!') {
            const end = source.indexOf('>', i);
            i = end === -1 ? n : end + 1;
            continue;
        }

        // Closing tag — pop until we match it (tolerant of stray closers)
        if (source[i + 1] === '/') {
            const end = source.indexOf('>', i);
            if (end === -1) break;
            let j = i + 2;
            while (j < end && /\s/.test(source[j])) j++;
            const tag = source.slice(j, end).replace(/\s+$/, '').toLowerCase();
            while (stack.length) {
                const top = stack[stack.length - 1];
                stack.pop();
                if (top.tag === tag) break;
            }
            i = end + 1;
            continue;
        }

        // A "<" that doesn't start a real tag (e.g. "a < b") — treat as text
        if (!/[a-zA-Z]/.test(source[i + 1] || '')) {
            parentChildren().push({ text: '<' });
            i++;
            continue;
        }

        // Opening tag
        let j = i + 1;
        while (j < n && /[a-zA-Z0-9:-]/.test(source[j])) j++;
        const tag = source.slice(i + 1, j).toLowerCase();
        const attrs = [];
        let selfClose = false;

        // Attributes until ">" or "/>"
        while (j < n) {
            if (source[j] === '>') { i = j + 1; break; }
            if (source[j] === '/' && source[j + 1] === '>') { selfClose = true; i = j + 2; break; }
            if (/\s/.test(source[j])) { j++; continue; }

            let k = j;
            while (k < n && !/[\s=/>]/.test(source[k]) && source[k] !== '/') k++;
            const name = source.slice(j, k);
            j = k;

            let value = '';
            if (source[j] === '=') {
                j++;
                while (j < n && /\s/.test(source[j])) j++;
                if (source[j] === '"' || source[j] === "'") {
                    const q = source[j];
                    j++;
                    const end = source.indexOf(q, j);
                    value = source.slice(j, end === -1 ? n : end);
                    j = end === -1 ? n : end + 1;
                } else {
                    let e = j;
                    while (e < n && !/\s/.test(source[e]) && source[e] !== '>') e++;
                    value = source.slice(j, e);
                    j = e;
                }
            }
            if (name) attrs.push({ name, value });
        }

        // Implicitly close tags that a new one of these ends (e.g. <li>…<li>)
        const closers = IMPLIED_CLOSES[tag] || [];
        while (stack.length && closers.includes(stack[stack.length - 1].tag)) stack.pop();

        const el = { tag, attrs, children: [] };
        parentChildren().push(el);
        if (!VOID_TAGS.has(tag) && !selfClose) stack.push(el);
    }

    return roots;
}

/**
 * Serialize a text node. Returns one of:
 *  - a plain JSON string          (static text)
 *  - a template literal           (text mixed with expressions, e.g. `$${x}`)
 *  - the raw expression itself    (node is nothing but an expression + whitespace)
 */
function serializeTextNode(value, code) {
    const raw = value;
    if (!raw.trim()) return null;

    // Split into literal / expression segments
    const parts = [];
    let rest = raw;
    while (rest.length) {
        const idx = rest.indexOf(EXPR_TOKEN);
        if (idx === -1) {
            parts.push({ literal: rest });
            break;
        }
        if (idx > 0) parts.push({ literal: rest.slice(0, idx) });
        const tail = rest.slice(idx + EXPR_TOKEN.length);
        const m = tail.match(/^(\d+)__/);
        if (!m) {
            parts.push({ literal: rest });
            break;
        }
        parts.push({ expr: code[+m[1]] });
        rest = tail.slice(m[0].length);
    }

    const hasExpr = parts.some(p => p.expr !== undefined);
    if (!hasExpr) return JSON.stringify(raw.trim());

    const hasRealText = parts.some(p => p.literal !== undefined && p.literal.trim() !== '');

    // Pure expressions (surrounded by whitespace only) — emit them raw
    const exprs = parts.filter(p => p.expr !== undefined);
    if (!hasRealText) {
        return exprs.length === 1 ? exprs[0].expr : `[${exprs.map(e => e.expr).join(', ')}]`;
    }

    // Mixed text + expressions. If an expression is too complex to interpolate
    // safely (contains backticks or ${), emit a children array instead.
    const complex = parts.some(p => p.expr !== undefined && (/`/.test(p.expr) || /\$\{/.test(p.expr)));

    if (complex) {
        const segs = [];
        parts.forEach((p, i) => {
            if (p.expr !== undefined) { segs.push(p.expr); return; }
            let lit = p.literal;
            if (i === 0) lit = lit.replace(/^\s+/, '');
            if (i === parts.length - 1) lit = lit.replace(/\s+$/, '');
            if (lit) segs.push(JSON.stringify(lit));
        });
        return `[${segs.join(', ')}]`;
    }

    // Template literal, trimming outer whitespace
    let out = '';
    parts.forEach((p, i) => {
        if (p.expr !== undefined) {
            out += '${' + p.expr + '}';
            return;
        }
        let lit = p.literal;
        if (i === 0) lit = lit.replace(/^\s+/, '');
        if (i === parts.length - 1) lit = lit.replace(/\s+$/, '');
        out += escapeTemplate(lit);
    });
    return '`' + out + '`';
}

/**
 * Serialize a child node. Returns [code, isQuotedText] or null (whitespace).
 * Quoted text (double-quoted string / template literal) is passed to h()
 * bare; everything else gets wrapped in [] by the parent.
 */
function serializeChild(node, code, indent) {
    if (node.text !== undefined) {
        const s = serializeTextNode(node.text, code);
        if (!s) return null;
        // Static text -> JSON string; mixed text -> template literal. Both are
        // quoted and pass to h() bare. A pure expression is not — it gets []
        // like any other child.
        const quoted = s.startsWith('"') || s.startsWith('`');
        return [s, quoted];
    }
    return [serializeNode(node, code, indent), false];
}

/** Serialize one parsed node into h() source. */
function serializeNode(node, code, indent = '') {
    if (node.text !== undefined) return serializeTextNode(node.text, code);

    const tag = TAG_ALIASES[node.tag] || node.tag;

    // Attributes -> props object (JSON-safe values)
    const attrs = {};
    node.attrs.forEach(attr => { attrs[attr.name] = attr.value; });
    const propEntries = Object.entries(attrs).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
    const propsStr = propEntries.length ? `{ ${propEntries.join(', ')} }` : '{}';

    // Children (recursive). Each entry: [code, isQuotedText]
    const children = node.children
        .map(c => serializeChild(c, code, indent + '  '))
        .filter(Boolean);

    if (!children.length) return `h("${tag}", ${propsStr})`;

    const pad = '\n' + indent + '    ';

    // Single quoted text child — pass it directly, no array. Everything else
    // (elements, expressions) is wrapped in [] even when alone.
    if (children.length === 1 && children[0][1]) {
        const [child] = children[0];
        return child.includes('\n')
            ? `h("${tag}", ${propsStr},${pad}${child}${pad})`
            : `h("${tag}", ${propsStr}, ${child})`;
    }

    // Everything else — wrap in an array (mite flattens nested arrays).
    const codes = children.map(c => c[0]);

    // A lone short expression stays inline: h("li", {}, [i])
    if (codes.length === 1 && !codes[0].includes('\n') && !codes[0].startsWith('h(')) {
        return `h("${tag}", ${propsStr}, [${codes[0]}])`;
    }

    const childrenStr = `[${pad}${codes.join(`,${pad}`)}${pad}]`;
    return `h("${tag}", ${propsStr}, ${childrenStr})`;
}

/** Core: parse an HTML string and return h() source. */
function htmlToHCore(htmlString) {
    const code = [];
    // Tokenize ${...} expressions on the RAW source first — they may contain
    // backtick HTML with literal "<" that would otherwise look like tags.
    let roots = parseHTML(extractExpressions(htmlString, code));

    // Drop whitespace-only text nodes at the top level
    roots = roots.filter(r => r.tag !== undefined || (r.text && r.text.trim()));
    if (!roots.length) return '// No HTML found';

    const rendered = roots.map(r => serializeNode(r, code)).filter(Boolean);

    // Multiple top-level nodes -> fragment
    return rendered.length === 1
        ? rendered[0]
        : `h("fragment", {}, [\n${rendered.map(r => '  ' + r).join(',\n')}\n])`;
}

/** Public API: HTML string -> mite h() syntax. */
export const htmlToH = (htmlString) => {
    if (!htmlString || !htmlString.trim()) return '// Paste valid HTML to begin';
    return htmlToHCore(htmlString);
};
