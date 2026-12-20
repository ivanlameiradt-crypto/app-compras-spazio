"""Gera src/tema-v3-computador.css a partir de src/styles.css (Direcao B, 19/12/2026).
Para cada regra de styles.css que mexe em tamanho de letra, altura minima, canto ou contorno de 2 px, emite a versao COMPACTA
(computador: tela de 1024 px ou mais, com mouse). O celular e o tablet com toque nao mudam de tamanho.
Uso: python scripts/gerar-tema-v3-computador.py   (rodar de novo se styles.css mudar)"""
import re, pathlib
RAIZ = pathlib.Path(__file__).resolve().parent.parent
fonte = (RAIZ / 'src' / 'styles.css').read_text(encoding='utf-8')
fonte = re.sub(r'/\*.*?\*/', '', fonte, flags=re.S)

def blocos(txt):
    """Lista (cabecalho, corpo) de nivel 1, respeitando chaves aninhadas."""
    saida, i, n = [], 0, len(txt)
    while i < n:
        j = txt.find('{', i)
        if j < 0: break
        cab = txt[i:j].strip(); prof = 1; k = j + 1
        while k < n and prof:
            if txt[k] == '{': prof += 1
            elif txt[k] == '}': prof -= 1
            k += 1
        saida.append((cab, txt[j + 1:k - 1])); i = k
    return saida

FONTE_MAP = {10: 10, 11: 11, 15: 14, 16: 14, 17: 14, 18: 15, 19: 16, 20: 16, 21: 17, 22: 18, 24: 19, 26: 20, 28: 20, 30: 20, 32: 22}
ALTURA_MAP = {48: 34, 52: 34, 56: 34, 60: 38, 64: 44, 68: 40}
RAIO_MAP = {8: 7, 10: 7, 12: 7, 14: 7, 16: 10, 18: 10, 24: 7}
IGNORAR_SELETOR = ('.aviso-versao', '.abertura', '.contador', '.avatar', '.barra-abas', '.recolher-menu', '.menu-pessoa-botao', '.sino')

def mapear(decls):
    saida = []
    for d in decls.split(';'):
        d = d.strip()
        if ':' not in d: continue
        p, v = [x.strip() for x in d.split(':', 1)]
        m = re.fullmatch(r'(\d+(?:\.\d+)?)px', v)
        if p == 'font-size' and m and int(float(m[1])) in FONTE_MAP:
            novo = FONTE_MAP[int(float(m[1]))]
            if novo != float(m[1]): saida.append(f'font-size: {novo}px')
        elif p == 'min-height' and m and int(float(m[1])) in ALTURA_MAP:
            saida.append(f'min-height: {ALTURA_MAP[int(float(m[1]))]}px')
        elif p == 'border-radius' and m and int(float(m[1])) in RAIO_MAP:
            saida.append(f'border-radius: {RAIO_MAP[int(float(m[1]))]}px')
        elif p == 'border' and re.fullmatch(r'2px solid (var\(--tinta\)|var\(--linha\)|var\(--v-linha\))', v):
            saida.append('border: 1px solid var(--borda-c)')
    return saida

def regras(txt, cond_ok):
    """Regras (seletor, decls) do trecho; entra em @media min-width quando serve ao computador."""
    out = []
    for cab, corpo in blocos(txt):
        if cab.startswith('@media'):
            if 'max-width' in cab or 'prefers-' in cab or 'print' in cab: continue
            m = re.search(r'min-width:\s*(\d+)px', cab)
            if not m: continue
            minimo = int(m[1])
            if minimo <= 1024:
                out += regras(corpo, cond_ok)
            else:
                out.append((cab, regras(corpo, cond_ok)))
        elif cab.startswith('@'):
            continue
        else:
            if any(cab.startswith(s) or (', ' + s) in cab for s in IGNORAR_SELETOR) and all(
                    any(x.strip().startswith(s) for s in IGNORAR_SELETOR) for x in cab.split(',')):
                continue
            novas = mapear(corpo)
            if novas: out.append((cab, novas))
    return out

def emitir(lst, nivel=1):
    esp = '  ' * nivel; linhas = []
    for cab, conteudo in lst:
        if isinstance(conteudo, list) and conteudo and isinstance(conteudo[0], tuple) and cab.startswith('@media'):
            linhas.append(f'{esp}{cab} {{'); linhas += emitir(conteudo, nivel + 1); linhas.append(f'{esp}}}')
        elif cab.startswith('@media'):
            continue
        else:
            linhas.append(f'{esp}{cab} {{ ' + '; '.join(conteudo) + '; }')
    return linhas

lst = regras(fonte, None)
cab = ['/* GERADO por scripts/gerar-tema-v3-computador.py a partir de src/styles.css (Direção B, 19/12/2026). Não editar à mão: rode o script de novo.',
       '   Só COMPUTADOR (1024 px ou mais, com mouse): letra 14, botão e campo 34, cantos 7/10, contorno 1 px. Celular e tablet com toque ficam como estão. */',
       '@media (min-width: 1024px) and (pointer: fine) {']
(RAIZ / 'src' / 'tema-v3-computador.css').write_text('\n'.join(cab + emitir(lst) + ['}']) + '\n', encoding='utf-8')
print(len(lst), 'regras')
