import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FiscalSemXml from '../../src/admin/FiscalSemXml'

describe('Fiscal sem XML (28/11): tela separada, dois modos, destino sempre a IJ', () => {
  it('abre no modo foto, troca para digitar, mostra o destino e deixa o Lançar apagado', async () => {
    render(<FiscalSemXml />)
    expect(screen.getByTestId('painel-foto')).toBeInTheDocument()
    expect(screen.getByTestId('sem-xml-destino')).toHaveTextContent('I. J. LAMEIRA SILVA')
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    await userEvent.click(screen.getByTestId('modo-digitar'))
    expect(screen.queryByTestId('painel-foto')).toBeNull()
    await userEvent.click(screen.getByTestId('sem-xml-mais-item'))
    expect(screen.getAllByTestId('sem-xml-item')).toHaveLength(2)
  })
})
