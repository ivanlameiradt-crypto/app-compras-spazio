# Comprar — lista de compra da semana

Lista de compra da semana no celular: o robô `compra-semanal` gera a lista na segunda, o administrador revisa e aprova, os compradores compram item a item por loja e cada compra fechada entra na fila de lançamento no Sischef.
Quem usa: compradores (celular) e administrador (celular e computador).

Fale com o Ivan em português simples, de dono de restaurante. Explique qualquer termo técnico.

## Antes de começar (IMPORTANTE)
- Antes de qualquer trabalho, rode `git pull` na `main` para garantir que a pasta está atualizada.

## Tecnologia
React 19 + Vite + react-router + Supabase + PWA. Sem Tailwind: o estilo fica em `src/styles.css`. Detalhes de uso e publicação no `README.md`.

## Como abrir para teste
- De verdade: copiar `.env.example` para `.env.local`, `npm install`, `npm run dev`. Pede login real: não use para teste.
- Demonstração (dados de exemplo, sem banco): `npm run demo` (porta 5199). Endereços: `http://127.0.0.1:5199/?papel=comprador#/comprar` ou `?papel=admin#/lancamentos`, `#/compra`, `#/receber`, `#/cupom`, `#/nota-sefaz`, `#/compra-avulsa`, `#/pessoas`, `#/resultados`. Há uma lista de exemplo (6 itens): o comprador escolhe a loja e marca item a item (a compra fica só na memória e some ao recarregar). Para o administrador aprovar a lista da semana, abra com `?lista=rascunho`. É só para olhar e testar as telas: os botões de salvar não gravam nada. Nunca vai no app publicado.

## Testes
- `npm test` (inclui as regras do banco num Postgres em memória) e `npm run build`.

## Publicação (CUIDADO)
- **Push na `main` publica sozinho** (GitHub Actions → GitHub Pages, https://comprar.spazioburgerpizza.cloud/).
- Por isso: trabalhe sempre em ramo próprio e só junte na `main` com aprovação do Ivan, depois do `testador-de-apps` e do `revisor-de-seguranca`.

## Visual
O manual de marca desta pasta continua valendo para a marca. Para telas, siga SEMPRE `C:\Users\ivanl\OneDrive\claude nuvem\design-apps\MANUAL-VISUAL.md` e `tema.css`.

## Regras
- Nenhuma senha, token ou chave no código: só o NOME da variável. A chave `service_role` fica só no servidor (Edge Function `gerenciar-usuarios`), nunca no celular.
- Mudança no banco (migração) só com plano de como desfazer.
- Tudo em português do Brasil.

## Agentes (ajudantes) para usar aqui
- `testador-de-apps`: depois de qualquer mudança e antes de publicar. Testa como o comprador e o administrador usam e lista o que quebrou.
- `revisor-de-seguranca`: antes de juntar qualquer coisa na `main` (que publica), e sempre que mexer em login, permissões ou regras do banco.
- `revisor-design`: quando mexer em tela. Compara com o MANUAL-VISUAL.md.

Quem constrói não confere o próprio trabalho: ao terminar uma mudança, chame o testador (e o revisor de segurança antes de publicar) e mostre ao Ivan o relatório deles.

## Ordens da central
- As ordens do Ivan para este app ficam em `C:\Users\ivanl\OneDrive\claude nuvem\app-principal\central\ordens\<app>\` (tk, comprar, delivery, assistente ou notanf). O comando `/ordens` faz a próxima.
- Só a conversa deste app mexe no app. Uma ordem de cada vez, nunca duas conversas ao mesmo tempo.
- Construir à parte, com ponto de volta. Publicar só com "Pode publicar: SIM" escrito na ordem (quem escreve é a Central), mesmo que haja autorização antiga para publicar sozinho.
- Retorno com prova: testador sempre; visual se mexeu em tela; integração se outro app lê; segurança antes de publicar.
- Nada publicado das 17h à meia-noite (Delivery: até 00h30).
- Dinheiro, nota fiscal, dados de clientes, banco ou servidor: segurança obrigatória, e o "pode" só depois do parecer.

## Como falar com o Ivan
- Pergunta para autorizar: até 3 linhas (o que vai fazer; o que muda para a loja; responda "pode" ou "não"). Uma por vez.
- Conclusão: até 5 linhas, em Feito / Falta / Preciso de você.
- Sem palavra técnica (ou explique entre parênteses). O detalhe vai para os arquivos.
- Se ele precisar ir a outra conversa: qual abrir, o que colar e o que vai ver.
