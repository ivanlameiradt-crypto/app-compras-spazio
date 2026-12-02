// MODO DEMONSTRAÇÃO: acesso de mentira. ?estado=carregando | login | (nada = dentro do app); ?papel=comprador.
import type { EstadoSessao } from '../auth/useSessao'
export function useSessao(): EstadoSessao {
  const q = new URLSearchParams(window.location.search)
  const estado = q.get('estado')
  if (estado === 'carregando') return { carregando: true }
  if (estado === 'login') return { carregando: false, sessao: null }
  const papel = q.get('papel') === 'comprador' ? 'comprador' : 'admin'
  const email = papel === 'admin' ? 'ivan@spazio.com' : 'ana@spazio.com'
  return { carregando: false, sessao: { user: { email, user_metadata: {} } } as never, usuario: { email, nome: papel === 'admin' ? 'Ivan' : 'Ana', papel, ativo: true } }
}
