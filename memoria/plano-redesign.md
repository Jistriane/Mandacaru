# Plano de redesign do frontend - MANDACARU (fiel às capturas)

Status: APROVADO / EM EXECUÇÃO.
Confiança atual: ~80%. Motivo: decisões de produto respondidas e etapas 1-3 com build verde; faltam páginas e leituras on-chain.

## Evidências (execução)
- Etapa 1: react-router-dom 7.18.7, tailwindcss/@tailwindcss/vite ^4 instalados; `npm run build` = 0.
- Etapa 2: FEE_BPS 100 (1%) em CreateDeal.tsx.
- Etapa 3: Layout.tsx criado; App.tsx sem header/footer/provider (JSX corrigido); main.tsx com BrowserRouter, WalletProviderComponent e rotas com Layout como pai; `npm run build` = 0.
- Etapa 6: `dispute_deadline` em `Case` (types e lib); `pages/Tribunal.tsx` criado; rota `/tribunal` em `main.tsx`; `npm run build` = 0. Árbitros e wiring são fallback fixo (contrato sem getter).
- Etapa 7 (Recibos): `getReceiptMetadata()` em `lib/contracts.ts`; `pages/Recibos.tsx` criado; rota `/recibos`; build 0; oxlint 0 erros; vitest 37/37.
- Etapa 8 (Reputação): `pages/Reputacao.tsx` reescrito conforme a captura; rota `/reputacao`; build 0; oxlint 0 erros; vitest 37/37. Pendente: legenda vazia em Ganhas/Perdidas.
- Etapa 9 (Deal não encontrado): `pages/DealNaoEncontrado.tsx` criado; rota `deals/:id`; `EmConstrucao` removido de `main.tsx`; ramo encontrado calcula `isBuyer`/`isSeller` pelo endereço conectado; build 0; oxlint 0 erros e 1 aviso (`set-state-in-effect` em Tribunal.tsx, o aviso de `main.tsx` sumiu); vitest 37/37.
- Lint: 0 erros, 11 avisos. Testes: 37/37 passam (4 arquivos).

### Rodada final
- Decisões confirmadas pelo usuário: (1) `DealCard` liga às ações reais do contrato (`fundDeal`, `markDelivered`, `releaseDeal`, `disputeDeal`, `expireDeal`), já implementado em `DealCard.tsx` (linhas 97 a 128). (2) Wizard de `/novo` segue o modelo de `create_deal` (buyer, seller, token, amount, expires_at); as 4 etapas já existem em `Novo.tsx`. (3) `decodeURIComponent` no `id` de `DealNaoEncontrado` fica.
- Tribunal.tsx: texto em inglês traduzido, mantendo a mensagem literal do contrato entre aspas. Decisão do agente, sem confirmação prévia do usuário.
- Verificação: `npm run build` = 0; `npx oxlint src` = 0 erros, 0 avisos (41 arquivos); `npx vitest run` = 3 arquivos, 28/28 testes. A contagem 37/37 de etapas anteriores estava desatualizada.
- Evidência desta rodada: `npm run build` exit 0; `npx oxlint src` 0 erros/0 avisos (41 arquivos); `npx vitest run` 28/28 em 3 arquivos. Legendas de Ganhas/Perdidas em `Reputacao.tsx` adicionadas (redigidas pelo agente, sem confirmação do usuário).
- Pendente, aguardando decisão do usuário:
  - `e2e/create-deal.spec.ts`: espera a landing antiga ("create new escrow deal"). Opções: remover ou reescrever para `/novo`.
  - `README.md` raiz, linhas 143–146: são transições do diagrama de estados (`Funded`/`Delivered`), não o trecho de e2e citado. Confirmar qual trecho corrigir.
  - `CreateDeal.tsx` e `CreateDeal.test.tsx` (git mostra deletados): confirmar remoção e atualizar referências em `README.md` raiz (linha 513) e `memoria/plano.md`.
- Leituras on-chain (`lib/contracts.ts`): sem decisão do usuário. Proposta de menor custo: manter texto fixo e registrar como limitação. Não alterar contratos nesta rodada.

### Rodada de correções (verificação final)
- Tribunal.tsx: aviso `set-state-in-effect` corrigido com estado inicial preguiçoso e retorno antecipado quando contratos não estão configurados.
- ProductionWalletProvider.tsx: `handleConnect` retornava `account?.address` do closure anterior (vazio na primeira conexão). O `connect` do stellar-wallet-kit é `Promise<void>` (node_modules/stellar-wallet-kit/dist/index.d.ts, linha 116). Tipo `connect: () => Promise<void>` padronizado em `stellar.ts`, `WalletProvider.tsx` e `ProductionWalletProvider.tsx`. O endereço é lido do estado reativo `account`.
- Verificação: `npx oxlint src` = 0 erros, 0 avisos (43 arquivos); `npm run build` = ok; `npx vitest run` = 4 arquivos, 37/37 testes.

### Etapa 5 (Painel)
- `pages/Painel.tsx` criado e ligado na rota `/` em `main.tsx`.
- `App.tsx` removido (sem uso). `import './App.css'` movido para `main.tsx`, pois `DealCard` e `DisputeFlow` dependem das classes.
- Build = 0. Lint: 0 erros, 10 avisos. Testes: 37/37.
- Pendente: texto "Conecte uma carteira" e rótulos ainda em português parcial nos componentes `DealCard`/`DisputeFlow`.

### Etapa 4 (Novo escrow)
- `pages/Novo.tsx` criado (wizard de 4 etapas: Partes, Valor e token, Prazo, Revisão; taxa 1%; envio via `createDeal`).
- Rota `novo` em `main.tsx` trocada de `EmConstrucao` para `<Novo />`.
- Build = 0. Lint: 0 erros, 10 avisos. Testes: 37/37.
- Pendente: `CreateDeal.tsx` continua em inglês e sem uso na rota; decidir remover ou traduzir.
Histórico do projeto continua em `memoria/plano.md` (não alterado).

## 1. Escopo visual (das 6 capturas)

Tema escuro (fundo quase preto esverdeado), acento âmbar (~#E5A00D) para botões primários e destaque ativo, verde para "Criar escrow"/"Continuar", cards com borda sutil.

Cabeçalho comum:
- Logo "MANDACARU" com ícone de cacto à esquerda.
- Navegação: Painel, Novo escrow, Tribunal, Recibos, Reputação. Item ativo com fundo cinza escuro.
- Badge "Futurenet — sem auditoria" (pontinho âmbar, borda âmbar).
- Botão "Conectar carteira" âmbar à direita.

Rodapé comum:
- "Contratos (Futurenet)" com os IDs de escrow_core, arbiter_court, receipt_token e reputation (em fonte monoespaçada, sublinhados).
- Texto: "Contratos sem auditoria. Não use com fundos reais. Código: github.com/Jistriane/Mandacaru (MIT)."

Telas:
- **Painel (`/`)**: hero com "SOROBAN · STELLAR" (âmbar), título "Escrow componível com arbitragem", parágrafo, botões "Criar escrow" (verde) e "Conectar carteira" (outline). Ilustração de cacto SVG verde com pontos âmbar à direita. Cards: Deals criados, Em disputa, Liquidados, Taxa 1% (fee_bps sobre o valor). Seção "Meus escrows" (estado vazio: "Conecte a carteira para ver os deals...") e painel "Abrir deal por ID" (input `0x...` e botão "Abrir").
- **Novo escrow (`/novo`)**: título e subtítulo "Chama escrow_core.create_deal. O depósito acontece depois, com fund, assinado pelo comprador." Stepper de 4 passos: 1. Partes, 2. Valor e token, 3. Prazo, 4. Revisão (passo ativo em âmbar). Passo 1: campos Comprador (buyer) com dica "Sugerido: a carteira conectada" e Vendedor (seller) com dica; botões "Voltar" (desabilitado) e "Continuar" (verde). Passos 2–4 não aparecem nas capturas: seguir o mesmo padrão e o texto do CreateDeal atual.
- **Tribunal (`/tribunal`)**: subtítulo "arbiter_court: casos abertos por dispute, janela de evidências e decisão em bps (rule → escrow_core.resolve)". Cards: Casos, Abertos, Árbitros (com "atribuição por rodízio"), Janela de evidências (1 h). Painel "Casos" (vazio: "Nenhum caso.") e painel "Árbitros cadastrados" com erro em laranja: "Sem árbitros: dispute falha com 'No arbiters available'." e rodapé com "Escrow vinculado: CCYIH...OERYW" e "Wiring travado: não".
- **Recibos (`/recibos`)**: subtítulo "receipt_token: comprovante on-chain de valor em custódia. Só o escrow_core cunha e queima." Cards: Nome (Receipt), Símbolo (RCT), Decimais declarados (18), Oferta total (0, "unidades base"). Painel "Saldo de recibos" com campo "Consultar outro endereço" (placeholder `G...`) e botão "Consultar"; texto "Conecte a carteira ou informe um endereço.". Painel "Ciclo de vida" com lista numerada (fund, release/expire, expire em Depositado, resolve) e caixa de info: "Transferências estão desabilitadas: o initialize grava txenabled = false e nenhuma função do contrato muda esse valor."
- **Deal não encontrado (`/deals/:id`)**: alerta âmbar com ícone "!", título "Deal não encontrado" e texto "Nenhum deal com este ID na instance storage do escrow_core desta rede.". Rodapé normal.
- **Reputação (`/reputacao`)**: rótulo "REPUTAÇÃO", endereço abreviado (GCNCD…D2QRJ) com botão "Copiar endereço". Cards: Concluídos (liquidação por release ou expire), Disputas (partes no open_case; árbitro no rule), Ganhas, Perdidas. Painel "Como ler" com "Sem registros para este endereço." e link verde "Consultar outro endereço".

## 2. Decisões já tomadas (respostas do usuário)
- Taxa: **1%** (FEE_BPS 250 → 100 em `CreateDeal.tsx`, texto e preview).
- Dados de Tribunal, Recibos e Reputação: **on-chain com fallback** (sem wallet/contrato, mostra os zeros das capturas).
- Roteamento: **react-router**.
- Layout: **instalar Tailwind**.

## 3. Rotas
`/` Painel · `/novo` Novo escrow · `/tribunal` · `/recibos` · `/reputacao` · `/deals/:id`. O `DisputeFlow` continua como modal (reaproveitado a partir do Tribunal/Painel). Rota `/create` e `/dispute/:caseId` do `MANDACARU-FRONTEND.md` ficam obsoletas. Confirmar.

## 4. Passos de implementação
1. Instalar `react-router-dom` e Tailwind (versão compatível com Vite 8 e React 19 a confirmar).
2. Criar `Layout` (header + footer) e tema âmbar em `index.css`/`App.css`, sem apagar classes usadas pelos testes.
3. Quebrar `App.tsx` em páginas: `PainelPage`, `NovoEscrowPage` (wizard de 4 passos), `TribunalPage`, `RecibosPage`, `ReputacaoPage`, `DealPage`.
4. Adicionar funções de leitura em `lib/contracts.ts`: metadados do receipt (name, symbol, decimals, total supply), `txenabled`, lista de árbitros, escrow vinculado, wiring travado, casos e reputação com fallback.
5. Corrigir `ProductionWalletProvider.handleConnect` (retorna endereço desatualizado na primeira conexão).
6. Verificar `getCase` (chamadas de método versus propriedade) e `rule` (tipo de `splitBps`) antes de confiar nos dados do Tribunal.
7. Atualizar testes: `CreateDeal.test.tsx` (layout em passos e taxa 1%), `DealCard.test.tsx`, `DisputeFlow.test.tsx`.

## 5. Evidências exigidas (antes de declarar pronto)
- `npm run build` (tsc -b + vite build) sem erros.
- `npm run lint` (oxlint) sem warnings.
- `npm run test:run` passando.
- Captura de tela de cada uma das 6 telas, comparada lado a lado com as referências.

## 6. Premissas
- Interface em português (as capturas estão em português). Os textos em inglês atuais serão traduzidos.
- Valores mostrados nas capturas (ex.: decimais 18, RCT, 1 h) são os valores reais lidos do contrato; o fallback usa os mesmos números.
- Ilustração do cacto é um SVG feito à mão (não há asset equivalente no projeto).

## 7. Perguntas pendentes
1. Confirmar que a interface inteira fica em português.
2. Tailwind: aceitar Tailwind v4 (`@tailwindcss/vite`) se a compatibilidade com Vite 8 for confirmada, ou prefere v3?
3. Confirmar as rotas (`/novo` em vez de `/create`, e `/deals/:id`).
4. ~~Passos 2–4 do wizard~~ Respondido: seguir o modelo de `create_deal` (já implementado em `Novo.tsx`).
