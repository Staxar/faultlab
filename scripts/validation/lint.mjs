import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {pathToFileURL} from 'node:url';

// Small dependency-free, versioned project rules. TypeScript parser is pinned by pnpm-lock.yaml.
// Deliberately not a substitute for a full general-purpose linter or security review.
export function lintSource(file, source) {
  const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const errors=[];
  function report(node,rule){
    const {line,character}=tree.getLineAndCharacterOfPosition(node.getStart(tree));
    errors.push(file+':'+(line+1)+':'+(character+1)+' '+rule);
  }
  function visit(node){
    if(ts.isDebuggerStatement(node))report(node,'no-debugger');
    if(ts.isCallExpression(node)||ts.isNewExpression(node)){
      const expr=node.expression;
      const name=ts.isIdentifier(expr)?expr.text:ts.isPropertyAccessExpression(expr)&&['globalThis','window','self'].includes(expr.expression.getText(tree))?expr.name.text:undefined;
      if(name==='eval'||name==='Function')report(node,'no-dynamic-code');
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);
  const scanner=ts.createScanner(ts.ScriptTarget.Latest,false,ts.LanguageVariant.Standard,source);
  for(let token=scanner.scan();token!==ts.SyntaxKind.EndOfFileToken;token=scanner.scan()){
    if((token===ts.SyntaxKind.SingleLineCommentTrivia||token===ts.SyntaxKind.MultiLineCommentTrivia)&&/@ts-(ignore|nocheck)\b/.test(scanner.getTokenText())){
      const {line}=tree.getLineAndCharacterOfPosition(scanner.getTokenPos());
      errors.push(file+':'+(line+1)+' no-typecheck-suppression');
    }
  }
  return errors;
}
function files(dir){
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):/\.tsx?$/.test(e.name)?[path.join(dir,e.name)]:[]);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const paths=[...files('packages/core/src'),...files('apps/extension/src'),...files('e2e'),...files('tests'),'playwright.config.ts','apps/extension/vite.config.ts'];
  const issues=paths.flatMap(file=>lintSource(file,fs.readFileSync(file,'utf8')));
  if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}
  else console.log('Lint passed: '+paths.length+' TypeScript files (no debugger, dynamic code or blanket typecheck suppression)');
}
