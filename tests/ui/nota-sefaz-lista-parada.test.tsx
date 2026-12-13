// Aviso de lista parada (12/12/2026): sem leitura nova do SisChef a lista pode mostrar nota já lançada.
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import NotaSefaz from '../../src/admin/NotaSefaz'

let lidaEm = ''
vi.mock('../../src/lib/api', () => ({
  notasALancar: () => Promise.resolve([]), notasLancadas: () => Promise.resolve([]), notasDescartadas: () => Promise.resolve([]),
  formasPadraoPorFornecedor: () => Promise.resolve({}), lancamentosSeguidosEmBoleto: () => Promise.resolve({}),
  fantasiasDosFornecedores: () => Promise.resolve({}), memoriaDeEmbalagem: () => Promise.resolve([]), catalogoProdutos: () => Promise.resolve([]),
  ultimaLeituraNotas: () => Promise.resolve({ lida_em: lidaEm, notas: 0, completa: true, origem: 'agendada' }),
}))
const abrir = () => render(<MemoryRouter><NotaSefaz /></MemoryRouter>)

describe('aviso de lista parada', () => {
  afterEach(() => vi.clearAllMocks())
  it('leitura velha: avisa com a data', async () => {
    lidaEm = new Date(Date.now() - 3 * 86_400_000).toISOString()
    abrir()
    expect((await screen.findByTestId('lista-parada')).textContent).toContain('Lista parada')
  })
  it('leitura de agora: sem aviso', async () => {
    lidaEm = new Date().toISOString()
    abrir()
    await screen.findByText('Nenhuma nota pendente da Receita agora.')
    expect(screen.queryByTestId('lista-parada')).toBeNull()
  })
})
