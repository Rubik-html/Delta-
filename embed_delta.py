import html
import re
import sys
from pathlib import Path

BASE = Path(__file__).parent
index = BASE / 'index.html'
delta = BASE / 'delta.py'
out = BASE / 'index_embedded.html'

if not index.exists():
    print('Nie znaleziono index.html')
    sys.exit(1)
if not delta.exists():
    print('Nie znaleziono delta.py')
    sys.exit(1)

text = delta.read_text(encoding='utf-8')
escaped = html.escape(text)

index_text = index.read_text(encoding='utf-8')
source_block = f'<pre class="delta-source">{escaped}</pre>'

if '<!-- DELTA_SOURCE -->' in index_text:
    new_index = index_text.replace('<!-- DELTA_SOURCE -->', source_block)
elif re.search(r'<pre class="delta-source">.*?</pre>', index_text, flags=re.S):
    new_index = re.sub(r'<pre class="delta-source">.*?</pre>', lambda m: source_block, index_text, flags=re.S)
elif '<div id="delta-content"' in index_text:
    new_index = re.sub(r'(<div[^>]*id=["\']delta-content["\'][^>]*>)', lambda m: m.group(1) + '\n    ' + source_block, index_text, flags=re.S)
else:
    print('Brak miejsca do osadzenia źródła. Upewnij się, że w index.html jest div#delta-content lub znacznik <!-- DELTA_SOURCE -->.')
    sys.exit(1)

out.write_text(new_index, encoding='utf-8')
print('Utworzono', out)
print('Otwórz index_embedded.html w przeglądarce (file:// działa, bo zawartość jest już osadzona).')
