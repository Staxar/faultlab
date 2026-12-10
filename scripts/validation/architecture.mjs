import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export function checkSource(file, source) {
  const issues = [];
  const normalized = file.replaceAll('\\', '/');
  const core = normalized.startsWith('packages/core/src/');
  const ui = normalized.startsWith('apps/extension/src/sidepanel/') && !normalized.endsWith('/dev-chrome.ts');
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  function visit(n) {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
      const spec = n.moduleSpecifier;
      if (spec && ts.isStringLiteral(spec)) checkImport(spec.text);
    }
    if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) {
      if (n.arguments[0] && ts.isStringLiteral(n.arguments[0])) checkImport(n.arguments[0].text);
    }
    if (ts.isIdentifier(n) && core && ['chrome','browser','window','document','localStorage','sessionStorage','navigator','XMLHttpRequest'].includes(n.text)) {
      const p = n.parent;
      if (!(ts.isPropertyAssignment(p) && p.name === n) && !(ts.isPropertyAccessExpression(p) && p.name === n && !['globalThis','global'].includes(p.expression.getText(tree)))) {
        issues.push('browser identifier in core: '+n.text);
      }
    }
    if (ui && (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n))) {
      const receiver = n.expression.getText(tree);
      const member = ts.isPropertyAccessExpression(n) ? n.name.text : (n.argumentExpression && ts.isStringLiteral(n.argumentExpression) ? n.argumentExpression.text : '');
      if (['chrome','globalThis.chrome','window.chrome'].includes(receiver) && member !== 'runtime') issues.push('UI must use runtime messaging, not chrome.'+member);
    }
    ts.forEachChild(n,visit);
  }
  function checkImport(spec) {
    const target = spec.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(normalized),spec)) : spec;
    if (core && (target.startsWith('apps/extension') || target.startsWith('@faultlab/extension') || /^(react(?:-dom)?|chrome)(\/|$)/.test(spec))) issues.push('extension/UI import in core: '+spec);
    if (ui && (target === 'apps/extension/src/background' || target === 'apps/extension/src/background.ts' || target.startsWith('apps/extension/src/background/'))) issues.push('UI imports background directly: '+spec);
  }
  visit(tree);
  return [...new Set(issues)];
}
function files(dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):/\.tsx?$/.test(e.name)?[path.join(dir,e.name)]:[]);
}
export function checkArchitecture() {
  const errors = [];
  for (const file of [...files('packages/core/src'),...files('apps/extension/src/sidepanel')]) {
    for (const issue of checkSource(file,fs.readFileSync(file,'utf8'))) errors.push(file+': '+issue);
  }
  const manifest = JSON.parse(fs.readFileSync('apps/extension/manifest.json','utf8'));
  if (manifest.manifest_version !== 3) errors.push('Manifest must stay MV3');
  const allowed = ['activeTab','debugger','storage','sidePanel','tabs'];
  for (const permission of [...(manifest.permissions??[]),...(manifest.optional_permissions??[])]) if (!allowed.includes(permission)) errors.push('Unreviewed permission: '+permission);
  if ((manifest.host_permissions??[]).length || (manifest.optional_host_permissions??[]).length) errors.push('Unreviewed host permissions');
  return errors;
}
