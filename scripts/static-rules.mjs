import ts from 'typescript';

export function inspect(path, text) {
  const issues = [];
  if (/\r|^\t|[ \t]+$/m.test(text)) issues.push('格式須使用 LF、空格縮排並移除行尾空白');
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  for (const error of source.parseDiagnostics) {
    issues.push(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  }
  function inspectTransaction(node) {
    const access = node.parent;
    if (!ts.isPropertyAccessExpression(access) || !['immediate', 'exclusive'].includes(access.name.text)
      || !ts.isCallExpression(access.parent) || access.parent.expression !== access) {
      issues.push('SQLite 寫入交易須在讀取前以 immediate 或 exclusive 取得寫鎖');
    }
    const callback = node.arguments?.[0];
    if (!callback || !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) {
      issues.push('SQLite 交易須使用可靜態檢查的行內回呼');
      return;
    }
    if (callback.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword)) {
      issues.push('SQLite 交易回呼不可使用 async');
    }
    function checkCatch(child) {
      if (ts.isCatchClause(child) && !child.block.statements.some(ts.isThrowStatement)) {
        issues.push('SQLite 交易內捕捉例外後須重新拋出，以觸發回滾');
      }
      ts.forEachChild(child, checkCatch);
    }
    checkCatch(callback.body);
  }

  function visit(node) {
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = node.expression.getText(source).split('.').at(-1);
      if (['eval', 'Function'].includes(name)) issues.push('禁止動態執行程式碼');
      if (name === 'transaction') inspectTransaction(node);
    }
    if (ts.isStringLiteralLike(node) && /\b(?:journal_mode\s*=\s*['"]?wal\b|synchronous\s*=\s*['"]?(?:off|normal|0|1)\b)/i.test(node.text)) {
      issues.push('SQLite 跨庫交易須保留 DELETE 和 FULL');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return issues;
}
