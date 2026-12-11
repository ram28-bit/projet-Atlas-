import ast
import json
import re
import sys


def inspect_file(path, source):
    tests, issues, algorithms = [], [], []
    try:
        tree = ast.parse(source, filename=path)
    except SyntaxError as error:
        return tests, [{'file': path, 'line': error.lineno or 1, 'issue': 'Syntax error', 'reason': error.msg, 'fix': 'Open this line and the line above it. Correct the Python syntax, then rerun the tests.'}], algorithms

    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef):
            if node.name.startswith('test_') or path.split('/')[-1].startswith('test_'):
                if node.name.startswith('test_'):
                    tests.append({'file': path, 'name': node.name, 'line': node.lineno})
            loops = [n for n in ast.walk(node) if isinstance(n, (ast.For, ast.While, ast.AsyncFor))]
            sorts = [n for n in ast.walk(node) if isinstance(n, ast.Call) and
                     (isinstance(n.func, ast.Name) and n.func.id == 'sorted' or
                      isinstance(n.func, ast.Attribute) and n.func.attr == 'sort')]
            if not loops and not sorts:
                continue
            nested = any(any(isinstance(inner, (ast.For, ast.While, ast.AsyncFor)) for inner in ast.walk(loop) if inner is not loop) for loop in loops)
            sort_in_loop = any(any(sort in ast.walk(loop) for sort in sorts) for loop in loops)
            if sort_in_loop:
                algorithm, time, explanation, suggestion = 'Repeated sorting', 'O(n² log n) possible', 'Sorting the collection inside a loop repeats an expensive operation.', 'Sort once before the loop if the order does not change.'
            elif nested:
                algorithm, time, explanation, suggestion = 'Nested iteration', 'O(n × m); O(n²) if both loops grow together', 'For each outer item, the inner loop may visit many items. This can become slow as both groups grow.', 'Move repeated calculations outside the inner loop. If the loop searches for matching items, try a dictionary or set lookup.'
            elif sorts:
                algorithm, time, explanation, suggestion = 'Sorting', 'O(n log n) for sorting', 'Sorting grows faster than a single pass through the data.', 'If only one minimum, maximum, or top item is needed, use a single pass.'
            else:
                algorithm, time, explanation, suggestion = 'Single pass', 'O(n) per loop', 'A loop visits each item once when its body does constant work.', 'This is usually efficient. Avoid repeating the same scan inside another loop.'
            allocations = any(isinstance(n, (ast.ListComp, ast.DictComp, ast.SetComp)) or
                              isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr in ('append', 'extend', 'add', 'update')
                              for n in ast.walk(node))
            space = 'O(n) possible' if allocations else 'O(1) for the visible loop body, excluding called functions'
            algorithms.append({'file': path, 'name': node.name, 'line': node.lineno, 'algorithm': algorithm, 'time': time, 'space': space, 'explanation': explanation, 'suggestion': suggestion})
        if isinstance(node, ast.ExceptHandler) and len(node.body) == 1 and isinstance(node.body[0], ast.Pass):
            issues.append({'file': path, 'line': node.lineno, 'issue': 'Error is silently ignored', 'reason': 'A failed operation may look successful.', 'fix': 'Catch the expected exception and report it, or let it reach the caller.'})
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'eval':
            issues.append({'file': path, 'line': node.lineno, 'issue': 'Use of eval()', 'reason': 'Input passed here can execute code.', 'fix': 'Use a parser suited to the expected data, such as json.loads for JSON.'})
    return tests, issues, algorithms


def main():
    files = json.load(sys.stdin)
    report = {'tests': [], 'issues': [], 'algorithms': []}
    for file in files:
        path = file['path']
        if path.endswith('.py'):
            tests, issues, algorithms = inspect_file(path, file['text'])
            report['tests'].extend(tests)
            report['issues'].extend(issues)
            report['algorithms'].extend(algorithms)
    json.dump(report, sys.stdout)


if __name__ == '__main__':
    main()
