/**
 * Finds UI text that is not translated. Run: npm run check:ui-text (exit code 1 when it finds any).
 *
 * In every .tsx file:
 *  - hardcoded: letters in JSX text, in an attribute or object key people read (title, label,
 *    placeholder, aria-label…), or in a string shown as a child
 *  - raw-number: a number rendered directly, which ignores the reader's numerals
 * In every translation call with a literal key:
 *  - message-number: a number given to "{x}" (must be "{x, number}"), or text given to a number
 * In the message files:
 *  - keys and arguments that differ between en and bn, and bn messages without any Bangla
 * In audit entries: actions, entities and field names without a label for the audit log page.
 *
 * A line that is right as it is: put `ui-text-ok: <why>` in a comment on it or on the line above.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import bn from "../src/lib/i18n/messages/bn.json";
import en from "../src/lib/i18n/messages/en.json";

const ROOT = path.resolve(import.meta.dirname, "..");
const READ_BY_PEOPLE = new Set(
  "title label placeholder alt aria-label aria-description aria-placeholder hint header caption emptyMessage subtitle description error message summary text".split(
    " ",
  ),
);
/** Names and abbreviations that stay the same in every language. */
const SAME_IN_BANGLA = /^(MPO|API|CSV|PDF|Excel|Redis|English|SMS)$/;
const LETTER = /\p{L}/u;
const BANGLA = /[ঀ-৿]/;

type Problem = { where: string; kind: string; text: string };
const problems: Problem[] = [];

// ---------- messages ----------

type Arg = { name: string; type: string };

/** Top-level and nested ICU arguments: {name}, {n, number}, {n, plural, one {…} other {…}}. */
function argsOf(message: string): Arg[] {
  const found: Arg[] = [];
  const walk = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== "{") continue;
      let depth = 1;
      let j = i + 1;
      for (; j < s.length && depth; j++) depth += s[j] === "{" ? 1 : s[j] === "}" ? -1 : 0;
      const body = s.slice(i + 1, j - 1);
      const m = /^\s*(\w+)\s*(?:,\s*(\w+)\s*(?:,([\s\S]*))?)?$/.exec(body);
      if (m) {
        found.push({ name: m[1]!, type: m[2] ?? "text" });
        // The branches of plural and select are messages themselves.
        const branches = m[3] ?? "";
        for (let b = 0; b < branches.length; b++) {
          if (branches[b] !== "{") continue;
          let d = 1;
          let e = b + 1;
          for (; e < branches.length && d; e++)
            d += branches[e] === "{" ? 1 : branches[e] === "}" ? -1 : 0;
          walk(branches.slice(b + 1, e - 1));
          b = e - 1;
        }
      }
      i = j - 1;
    }
  };
  walk(message);
  return found;
}

const flatten = (node: object, prefix = ""): [string, string][] =>
  Object.entries(node).flatMap(([k, v]) =>
    typeof v === "string" ? [[prefix + k, v] as [string, string]] : flatten(v, `${prefix}${k}.`),
  );

const english = new Map(flatten(en));
const bangla = new Map(flatten(bn));

function checkMessages() {
  const add = (key: string, kind: string, text: string) =>
    problems.push({ where: `messages: ${key}`, kind, text });
  for (const key of new Set([...english.keys(), ...bangla.keys()])) {
    const e = english.get(key);
    const b = bangla.get(key);
    if (e === undefined || b === undefined) {
      add(key, "missing-key", e === undefined ? "not in en.json" : "not in bn.json");
      continue;
    }
    const names = (m: string) => [...new Set(argsOf(m).map((a) => a.name))].sort().join(", ");
    if (names(e) !== names(b)) add(key, "arguments", `en {${names(e)}} / bn {${names(b)}}`);
    // Words left once the arguments are taken out; none means there is nothing to translate.
    const words = b.replace(/\{\w+(?:, \w+)?\}/g, " ");
    if (LETTER.test(words) && !BANGLA.test(words) && !SAME_IN_BANGLA.test(words.trim()))
      add(key, "not-bangla", b);
  }
}

// ---------- code ----------

const NUMBER = ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike;

function checkCode() {
  const config = ts.readConfigFile(path.join(ROOT, "tsconfig.json"), (f) =>
    readFileSync(f, "utf8"),
  );
  const { fileNames, options } = ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT);
  const program = ts.createProgram(
    fileNames.filter((f) => f.startsWith(path.join(ROOT, "src"))),
    { ...options, noEmit: true, incremental: false },
  );
  const checker = program.getTypeChecker();

  const parts = (t: ts.Type): ts.Type[] => (t.isUnion() ? t.types : [t]);
  const has = (t: ts.Type, flags: number) => parts(t).some((p) => p.flags & flags);

  for (const file of program.getSourceFiles()) {
    if (file.isDeclarationFile || !file.fileName.startsWith(`${ROOT}/src/`)) continue;
    if (/\.test\.|\/generated\//.test(file.fileName)) continue;
    const lines = file.text.split("\n");
    const tsx = file.fileName.endsWith(".tsx");
    /** Translator variable → its namespace ("" = root). */
    const namespaces = new Map<ts.Symbol, string>();

    const report = (node: ts.Node, kind: string, text: string) => {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
      if ([lines[line], lines[line - 1]].some((l) => l?.includes("ui-text-ok:"))) return;
      problems.push({
        where: `${path.relative(ROOT, file.fileName)}:${line + 1}`,
        kind,
        text: text.trim().replace(/\s+/g, " ").slice(0, 90),
      });
    };

    /** The literal strings an expression can produce, through ?: && || and templates. */
    const literals = (e: ts.Expression): ts.Node[] => {
      if (ts.isStringLiteralLike(e)) return LETTER.test(e.text) ? [e] : [];
      if (ts.isTemplateExpression(e))
        return [e.head, ...e.templateSpans.map((s) => s.literal)].filter((l) =>
          LETTER.test(l.text),
        );
      if (ts.isParenthesizedExpression(e)) return literals(e.expression);
      if (ts.isConditionalExpression(e)) return [...literals(e.whenTrue), ...literals(e.whenFalse)];
      if (ts.isBinaryExpression(e)) {
        const op = e.operatorToken.kind;
        if (op === ts.SyntaxKind.AmpersandAmpersandToken) return literals(e.right);
        if (
          op === ts.SyntaxKind.BarBarToken ||
          op === ts.SyntaxKind.QuestionQuestionToken ||
          op === ts.SyntaxKind.PlusToken
        )
          return [...literals(e.left), ...literals(e.right)];
      }
      return [];
    };
    /** Numbers an expression shows as they are. */
    const numbers = (e: ts.Expression): ts.Expression[] => {
      if (ts.isParenthesizedExpression(e)) return numbers(e.expression);
      if (ts.isConditionalExpression(e)) return [...numbers(e.whenTrue), ...numbers(e.whenFalse)];
      if (ts.isTemplateExpression(e)) return e.templateSpans.flatMap((s) => numbers(s.expression));
      if (
        ts.isBinaryExpression(e) &&
        e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      )
        return numbers(e.right);
      // String(5), n.toString(), n.toFixed(2)
      if (ts.isCallExpression(e)) {
        const { expression: fn, arguments: args } = e;
        const source =
          fn.getText(file) === "String"
            ? args[0]
            : ts.isPropertyAccessExpression(fn) && /^(toString|toFixed)$/.test(fn.name.text)
              ? fn.expression
              : undefined;
        if (source && numbers(source).length) return [e];
      }
      const type = checker.getTypeAtLocation(e);
      // Something typed ReactNode is checked where it is made.
      return has(type, NUMBER) && !has(type, ts.TypeFlags.Object) ? [e] : [];
    };
    /** The code around this expression expects something to show (ReactNode). */
    const isShown = (e: ts.Expression) => {
      const type = checker.getContextualType(e);
      return Boolean(type?.isUnion() && type.types.some((p) => p.symbol?.name === "ReactPortal"));
    };
    const checkShown = (e: ts.Expression) => {
      for (const l of literals(e)) report(l, "hardcoded", l.getText(file));
      for (const n of numbers(e)) report(n, "raw-number", n.getText(file));
    };

    const translator = (init: ts.Expression): string | null => {
      const call = ts.isAwaitExpression(init) ? init.expression : init;
      if (!ts.isCallExpression(call)) return null;
      if (!/^(useTranslations|getTranslations)$/.test(call.expression.getText(file))) return null;
      const arg = call.arguments[0];
      return arg ? (ts.isStringLiteralLike(arg) ? arg.text : null) : "";
    };

    const checkCall = (call: ts.CallExpression) => {
      const callee = ts.isPropertyAccessExpression(call.expression)
        ? call.expression.expression
        : call.expression;
      const symbol = checker.getSymbolAtLocation(callee);
      const ns = symbol && namespaces.get(symbol);
      const [key, values] = call.arguments;
      if (ns === undefined || !key || !values) return;
      const full = (k: string) => (ns ? `${ns}.${k}` : k);
      // A template key like `state.${s}` stands for every message that fits it.
      const keysOf = (k: ts.Expression): string[] => {
        if (ts.isStringLiteralLike(k)) return [full(k.text)];
        if (ts.isParenthesizedExpression(k)) return keysOf(k.expression);
        if (ts.isConditionalExpression(k)) return [...keysOf(k.whenTrue), ...keysOf(k.whenFalse)];
        if (!ts.isTemplateExpression(k)) return [];
        const pattern = full(
          k.head.text + k.templateSpans.map((p) => `*${p.literal.text}`).join(""),
        );
        const re = new RegExp(`^${pattern.replace(/\./g, "\\.").replace(/\*/g, "[^.]+")}$`);
        return [...english.keys()].filter((m) => re.test(m));
      };
      const keys = keysOf(key);
      for (const prop of checker.getTypeAtLocation(values).getProperties()) {
        const type = checker.getTypeOfSymbolAtLocation(prop, values);
        for (const k of keys)
          for (const [lang, m] of [
            ["en", english.get(k)],
            ["bn", bangla.get(k)],
          ] as const)
            for (const a of argsOf(m ?? "").filter((x) => x.name === prop.name)) {
              if (a.type === "text" && has(type, NUMBER))
                report(call, "message-number", `${lang} ${k} {${a.name}} gets a number`);
              if (
                (a.type === "number" || a.type === "plural") &&
                has(type, ts.TypeFlags.StringLike)
              )
                report(call, "message-number", `${lang} ${k} {${a.name}, ${a.type}} gets text`);
            }
      }
    };

    /** { entity, action, before, after }: what the audit log page will have to name. */
    const checkAudit = (node: ts.ObjectLiteralExpression) => {
      const prop = (name: string) => {
        const p = node.properties.find((x) => x.name?.getText(file) === name);
        return p && (ts.isPropertyAssignment(p) ? p.initializer : p);
      };
      const [action, entity] = [prop("action"), prop("entity")];
      // src/lib/audit.ts passes on whatever it is given.
      if (!action || !entity || file.fileName.endsWith("/lib/audit.ts")) return;
      const need = (at: ts.Node, kind: string, name: string) => {
        if (!english.has(`auditPage.${kind}.${name}`))
          report(at, "audit-label", `auditPage.${kind}.${name} is missing`);
      };
      for (const t of parts(checker.getTypeAtLocation(action)))
        if (t.isStringLiteral()) need(action, "actions", t.value.replace(/\./g, "_"));
      for (const t of parts(checker.getTypeAtLocation(entity)))
        if (t.isStringLiteral()) need(entity, "entities", t.value);
      for (const side of [prop("before"), prop("after")]) {
        if (!side) continue;
        for (const t of parts(checker.getTypeAtLocation(side))) {
          if (!has(t, ts.TypeFlags.Object | ts.TypeFlags.Intersection)) continue;
          if (checker.isArrayType(t)) continue;
          for (const p of checker.getPropertiesOfType(t)) need(side, "fields", p.name);
        }
      }
    };

    const visit = (node: ts.Node) => {
      if (ts.isObjectLiteralExpression(node)) checkAudit(node);
      if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
        const ns = translator(node.initializer);
        const symbol = checker.getSymbolAtLocation(node.name);
        if (ns !== null && symbol) namespaces.set(symbol, ns);
      }
      if (ts.isCallExpression(node)) checkCall(node);
      if (tsx) {
        if (ts.isJsxText(node) && LETTER.test(node.text)) report(node, "hardcoded", node.text);
        if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent))
          checkShown(node.expression);
        // What a render function gives back: cell: (row) => row.count.
        const given = ts.isArrowFunction(node)
          ? ts.isBlock(node.body)
            ? undefined
            : node.body
          : ts.isReturnStatement(node)
            ? node.expression
            : undefined;
        if (given && isShown(given)) checkShown(given);
        const named =
          ts.isJsxAttribute(node) && node.initializer
            ? {
                name: node.name.getText(file),
                value: ts.isJsxExpression(node.initializer)
                  ? node.initializer.expression
                  : (node.initializer as ts.Expression),
              }
            : ts.isPropertyAssignment(node)
              ? { name: node.name.getText(file).replace(/["']/g, ""), value: node.initializer }
              : null;
        // cell: count("PRESENT"), where the call gives back the render function.
        if (named?.value && !ts.isArrowFunction(named.value)) {
          const [wanted, made] = [
            checker.getContextualType(named.value),
            checker.getTypeAtLocation(named.value),
          ].map((t) => t?.getNonNullableType().getCallSignatures()[0]?.getReturnType());
          if (wanted?.isUnion() && wanted.types.some((p) => p.symbol?.name === "ReactPortal")) {
            if (made && has(made, NUMBER) && !has(made, ts.TypeFlags.Object))
              report(named.value, "raw-number", named.value.getText(file));
          }
        }
        if (named?.value && (READ_BY_PEOPLE.has(named.name) || isShown(named.value)))
          checkShown(named.value);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
}

checkMessages();
checkCode();
const lines = [...new Set(problems.map((p) => `${p.where}  [${p.kind}]  ${p.text}`))];
for (const l of lines) console.log(l);
console.log(lines.length ? `\n${lines.length} problems` : "UI text: no problems");
process.exit(lines.length ? 1 : 0);
