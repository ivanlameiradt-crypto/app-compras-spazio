import { readFileSync } from 'node:fs'

const invoke = vi.fn()
vi.mock('../../src/lib/supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, auth: { getSession: async () => ({ data: { session: null }, error: null }) } } }))
import { lerNotaPorFoto } from '../../src/lib/api'
import { contarPaginasDoPdf, MAX_PAGINAS_PDF, TEXTO_PDF_PAGINAS } from '../../src/admin/notaFotoRegras'

const pdf = (paginas: number) => new File(['%PDF-1.4\n1 0 obj << /Type /Pages /Count 9 >> endobj\n' + '<< /Type /Page /Parent 1 0 R >>\n'.repeat(paginas)], 'n.pdf', { type: 'application/pdf' })

describe('PDF com muitas páginas (OR-28)', () => {
  beforeEach(() => invoke.mockReset())
  it('conta /Type /Page e não conta /Type /Pages', () => {
    expect(contarPaginasDoPdf('<< /Type /Pages >> << /Type /Page >> <</Type/Page>>')).toBe(2)
    expect(MAX_PAGINAS_PDF).toBe(5)
  })
  it('a tela recusa PDF com mais de 5 páginas sem chamar a função', async () => {
    await expect(lerNotaPorFoto(pdf(6))).rejects.toThrow(TEXTO_PDF_PAGINAS)
    expect(invoke).not.toHaveBeenCalled()
  })
  it('PDF de 5 páginas segue para a função', async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null })
    await lerNotaPorFoto(pdf(5))
    expect(invoke).toHaveBeenCalledWith('ler-nota-foto', expect.objectContaining({ body: expect.objectContaining({ tipo: 'application/pdf' }) }))
  })
})

describe('campo duvidoso em amarelo (OR-28)', () => {
  it('a regra do campo amarelo tem especificidade para vencer a regra geral de campos', () => {
    const css = readFileSync('src/styles.css', 'utf8')
    expect(css).toMatch(/label\.campo-incerto > input:not\(\[type='checkbox'\]\):not\(\[type='radio'\]\):not\(\[type='file'\]\)\s*\{[^}]*background: var\(--aviso-fundo\)/)
  })
  it('o amarelo é mais forte (borda amarela de 2 px) e a faixa "Lendo" respeita reduced-motion', () => {
    const css = readFileSync('src/styles.css', 'utf8')
    expect(css).toMatch(/label\.campo-incerto > input[^{]*\{[^}]*border: 2px solid var\(--amarelo\)/)
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.lendo-nota-giro \{ animation: none/)
  })
})
