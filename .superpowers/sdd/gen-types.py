# Regenerates lib/supabase/types.ts from STAGING and re-applies the nullable RPC
# arguments the generator cannot express (the functions accept NULL; callers pass it).
import re, subprocess
ref = 'ofxmoxpvwbemfouaowoa'
out = subprocess.run(['npx.cmd','--yes','supabase','gen','types','typescript','--project-id',ref,'--schema','public'],
                     capture_output=True, check=True).stdout.decode('utf-8').replace('\r\n','\n')
assert out.startswith('export type Json') and len(out) > 100000

def patch(src, fn, args=(), returns=None):
    m = re.search(r'^      %s: \{\n.*?^      \}\n' % fn, src, re.S | re.M)
    assert m, fn
    block = m.group(0)
    for a in args:
        block, n = re.subn(r'(\b%s\??: )(string|number)\b' % a, r'\1\2 | null', block)
        assert n, (fn, a)
    if returns:
        block, n = re.subn(r'Returns: %s\b' % returns, 'Returns: %s | null' % returns, block)
        assert n, (fn, 'Returns')
    return src[:m.start()] + block + src[m.end():]

out = patch(out, 'coin_apply', ['p_reference', 'p_description'], 'number')
out = patch(out, 'wallet_apply', ['p_reference', 'p_note'], 'number')
out = patch(out, 'record_manual_invitation_payment', ['p_note'])
open('lib/supabase/types.ts','w',encoding='utf-8',newline='\r\n').write(out)
