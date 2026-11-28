"""Package the web game as a self-contained Android WebView page."""

import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IMPORT = re.compile(r"^import \{ (.+) \} from '(.+)';$", re.M)
EXPORT = re.compile(r'^(export )(?=(?:const|function|class) (\w+))', re.M)


def page():
    modules = {}

    def visit(path):
        path = path.resolve()
        if path in modules:
            return
        source = path.read_text(encoding='utf-8')

        def link(match):
            dependency = (path.parent / match[2]).resolve()
            visit(dependency)
            return f'const {{ {match[1]} }} = modules[{json.dumps(dependency.stem)}];'

        source = IMPORT.sub(link, source)
        exports = [match[2] for match in EXPORT.finditer(source)]
        source = EXPORT.sub('', source)
        if re.search(r'^(?:import|export)\b', source, re.M):
            raise ValueError(f'Unsupported import or export in {path.name}')
        modules[path] = (
            f'modules[{json.dumps(path.stem)}] = (() => {{\n{source}\n'
            f'return {{ {", ".join(exports)} }};\n}})();'
        )

    public = ROOT / 'public'
    visit(ROOT / 'android' / 'solo.js')
    visit(ROOT / 'android' / 'online.js')
    visit(public / 'app.js')
    scripts = [part for path, part in modules.items() if path.stem != 'app']
    models = {f'./assets/{path.name}': base64.b64encode(path.read_bytes()).decode('ascii')
              for path in sorted((public / 'assets').glob('*.glb'))}
    scripts.append('globalThis.belBuahAndroid = { solo: modules.solo.createSoloSession(), '
                   'serverAddress: modules.online.serverAddress, models: ' + json.dumps(models) + ' };')
    scripts.append(modules[public / 'app.js'])
    script = '"use strict";\nconst modules = Object.create(null);\n' + '\n'.join(scripts)
    if '</script' in script.lower():
        raise ValueError('The inline script contains an HTML script end tag')
    html = (public / 'index.html').read_text(encoding='utf-8')
    icon = base64.b64encode((public / 'assets' / 'bel-buah-icon.png').read_bytes()).decode('ascii')
    html = html.replace('./assets/bel-buah-icon.png', 'data:image/png;base64,' + icon)
    html = re.sub(r'<link rel="stylesheet" href="\./([\w-]+\.css)\?[^"]+">',
                  lambda m: '<style>' + (public / m[1]).read_text(encoding='utf-8') + '</style>', html)
    html = re.sub(r'\s*<script type="module" src="\./app\.js\?[^"]+"></script>', '', html)
    return html.replace('</body>', '<script>\n' + script + '\n</script>\n</body>')
