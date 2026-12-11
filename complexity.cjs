const ts = require('typescript');

function inspectJavaScript(files) {
  const algorithms = [];
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file.path) || /(?:^|\/)(?:test|tests)\//.test(file.path)) continue;
    const kind = /\.tsx?$/.test(file.path) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const source = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true, kind);
    function inspectFunction(node, name) {
      let loops = 0, depth = 0, nested = false, sort = false, shift = false, grows = false, arrayPass = false;
      function visit(child) {
        if (child !== node && ts.isFunctionLike(child)) return;
        const isLoop = ts.isForStatement(child) || ts.isForOfStatement(child) || ts.isForInStatement(child) || ts.isWhileStatement(child) || ts.isDoStatement(child);
        if (isLoop) { loops++; if (depth) nested = true; depth++; }
        if (ts.isCallExpression(child) && ts.isPropertyAccessExpression(child.expression)) {
          const method = child.expression.name.text;
          if (method === 'sort') sort = true;
          if (method === 'shift') shift = true;
          if (['push','add','set'].includes(method)) grows = true;
          if (['map','filter','reduce','forEach'].includes(method)) arrayPass = true;
        }
        ts.forEachChild(child, visit);
        if (isLoop) depth--;
      }
      ts.forEachChild(node, visit);
      if (!loops && !sort && !arrayPass) return;
      const body = node.getText(source);
      const breadth = shift && loops > 1 && /\b(?:neighbor|neighbour|queue|distance|visited)\b/i.test(body);
      let algorithm, time, space, explanation, suggestion;
      if (breadth) {
        algorithm = 'Breadth-first search with an array queue';
        time = 'O(V² + E) possible';
        space = 'O(V + E)';
        explanation = 'The search visits nearby places first. Removing the first array item shifts the remaining queue, which can add extra work as the graph grows.';
        suggestion = 'Keep a read index instead of calling shift(). The queue then advances without moving earlier items; the search can approach O(V + E).';
      } else if (sort && loops) {
        algorithm = 'Sorting inside a loop'; time = 'O(n² log n) possible'; space = 'Depends on the sort';
        explanation = 'The code may sort the collection again on each pass through a loop.';
        suggestion = 'If the order does not change, sort once before the loop.';
      } else if (nested) {
        algorithm = 'Nested iteration'; time = 'O(n × m)'; space = grows ? 'O(n) possible' : 'O(1) extra for the visible loops';
        explanation = 'For each outer item, the inner loop may visit another collection.';
        suggestion = 'Move repeated work outside the inner loop, or use a Map or Set for repeated lookups.';
      } else if (shift && loops) {
        algorithm = 'Array queue scan'; time = 'O(n²) possible'; space = 'O(n) possible';
        explanation = 'Each shift() can move the remaining array items while the loop runs.';
        suggestion = 'Advance a read index instead of removing the first item.';
      } else if (sort) {
        algorithm = 'Sorting'; time = 'O(n log n)'; space = 'Depends on the sort';
        explanation = 'Sorting usually takes more work than a single pass through the collection.';
        suggestion = 'If you only need one smallest or largest value, scan once instead.';
      } else {
        algorithm = 'Single pass'; time = 'O(n) per visible loop'; space = grows ? 'O(n) possible' : 'O(1) extra for the visible loop';
        explanation = 'The visible code passes over a collection once.';
        suggestion = 'This is usually efficient. Check any functions called inside the loop for extra scans.';
      }
      algorithms.push({file:file.path,name,line:source.getLineAndCharacterOfPosition(node.getStart(source)).line+1,algorithm,time,space,explanation,suggestion});
    }
    function walk(node) {
      if (ts.isFunctionDeclaration(node) && node.name) inspectFunction(node,node.name.text);
      else if (ts.isMethodDeclaration(node) && node.name) inspectFunction(node,node.name.getText(source));
      else if (ts.isVariableDeclaration(node) && node.name && node.initializer && (ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer))) inspectFunction(node.initializer,node.name.getText(source));
      ts.forEachChild(node,walk);
    }
    walk(source);
  }
  return algorithms;
}
module.exports = {inspectJavaScript};
