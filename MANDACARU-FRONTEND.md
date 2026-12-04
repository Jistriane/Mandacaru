# Mandacaru — especificação de frontend

> **Objetivo:** definir uma interface clara, acessível e segura para escrow e
> arbitragem na Stellar. Esta especificação não afirma que os fluxos descritos
> já estejam integralmente implementados ou validados com carteiras reais.

## 1. Princípios de produto

1. **Segurança visível:** mostrar rede, contrato, ativo, valor, taxa e estado da
   transação antes de pedir assinatura.
2. **Sem falsa certeza:** diferenciar estado lido, estado indexado, dado ausente
   e falha de RPC.
3. **Ações irreversíveis explícitas:** explicar consequências antes de assinar.
4. **Progressive disclosure:** interface simples por padrão, detalhes técnicos
   acessíveis quando necessários.
5. **Sem esconder riscos:** não apresentar recibos como prova de custódia,
   reputação como garantia ou mocks como atividade on-chain.
6. **Resiliência:** preservar contexto e oferecer nova tentativa após erros,
   sem repetir silenciosamente uma transação cujo resultado seja desconhecido.

## 2. Navegação

- **Painel** — deals do usuário, filtros e estados.
- **Novo escrow** — wizard de criação.
- **Tribunal** — casos encontrados pelo indexador ou consulta direta por ID.
- **Recibos** — saldos, com aviso de que são registros históricos e não prova de
  custódia.
- **Reputação** — contadores disponíveis, com explicação de que não são garantia
  de comportamento futuro.
- **Detalhe do deal** — timeline, partes, ativo, estado, prazo e ações permitidas.

## 3. Estrutura visual do painel

### Cabeçalho

Exibir sempre:

- rede configurada;
- estado da conexão da carteira;
- endereço conectado, abreviado e copiável;
- aviso de rede divergente quando a carteira, RPC, passphrase ou contrato não
  corresponderem;
- indicador de protótipo/testnet e ausência de auditoria, quando aplicável.

O rótulo visual da rede não deve ser tratado como prova de que a carteira está
na mesma rede.

### Resumo

Cards de resumo:

- deals ativos;
- ação necessária;
- disputas em andamento;
- últimos eventos confirmados.

Não agregar valores de tokens diferentes sem conversão confiável e explícita.

### Lista de deals

Cada card deve mostrar:

- ID e estado;
- papel do usuário: comprador, vendedor ou árbitro;
- ativo e unidades humanas, com decimais obtidos do contrato;
- contraparte;
- prazo e fonte do prazo;
- última atualização e nível de confirmação;
- ação principal compatível com papel e estado;
- indicação de cobertura parcial quando os dados vierem do indexador.

## 4. Wizard “Novo escrow”

### Etapa 1 — Partes

- comprador preenchido com a carteira conectada;
- vendedor validado como chave Stellar;
- bloquear endereços iguais;
- apresentar erros inline e acessíveis;
- não avançar enquanto os dados forem inválidos.

### Etapa 2 — Ativo e valor

- selecionar somente ativo permitido pelo contrato;
- buscar metadados e decimais via RPC;
- bloquear o avanço se os decimais não estiverem disponíveis;
- rejeitar casas decimais excedentes e valores fora dos limites suportados;
- mostrar valor bruto e unidade mínima;
- nunca presumir que um ativo é válido apenas porque seu Contract ID tem
  formato correto.

### Etapa 3 — Prazo

- aceitar prazo dentro dos limites do contrato;
- mostrar data/hora local e explicar que o ledger é a autoridade;
- alertar que relógio local não garante aceitação da transação.

### Etapa 4 — Revisão e assinatura

Resumo antes de assinar:

- rede;
- comprador e vendedor;
- contrato de escrow;
- ativo e Contract ID;
- valor bruto e decimais;
- prazo;
- taxa efetiva, se consultável;
- limitações e ação solicitada.

Se a taxa não puder ser consultada, indicar “indisponível” e explicar o
impacto. Não apresentar um valor líquido inventado.

## 5. Estados de transação

Modelar a operação com estados explícitos:

1. `idle`
2. `validating`
3. `simulating`
4. `awaiting_wallet`
5. `signed`
6. `submitting`
7. `pending_confirmation`
8. `confirmed`
9. `failed`
10. `unknown_result`

Em `unknown_result`, não oferecer repetição automática. Consultar o hash da
transação ou permitir que o usuário reconsulte antes de tentar novamente.

A interface deve distinguir:

- transação simulada;
- transação assinada;
- transação submetida;
- transação incluída;
- transação confirmada com sucesso;
- transação falhou;
- resultado ainda desconhecido.

## 6. Ações por estado

A tabela deve refletir a lógica vigente dos contratos e ser validada contra a
interface implantada antes de cada release.

| Estado | Ação possível | Texto de confirmação |
|---|---|---|
| Created | Cancelar, quando autorizado | “Cancela o deal sem movimentar fundos.” |
| Created | Financiar, pelo comprador | Mostrar ativo, quantidade e autorização necessária |
| Funded | Marcar como entregue, pelo vendedor | Explicar que registra a entrega, não libera fundos |
| Funded | Abrir disputa, pelo comprador | Explicar janela de evidências e arbitragem |
| Delivered | Liberar, pelo comprador | Mostrar destinatário, taxa consultável e valor líquido |
| Funded/Delivered | Abrir disputa, pelo comprador | Mostrar consequência e prazos |
| Disputed | Enviar evidência, se permitido | Explicar que hash pode ser público e não é o conteúdo da evidência |
| Disputed | Decidir, pelo árbitro designado | Exibir cálculo completo do split e do líquido |
| Deal expirado elegível | Expirar | Mostrar distribuição resultante antes da assinatura |

As ações devem ser habilitadas com base no estado lido do contrato, no papel
conectado e nas regras do contrato. A UI não deve ser a autoridade de
autorização.

## 7. Disputas

O painel da disputa deve conter:

- ID do caso e do deal;
- partes envolvidas;
- árbitro designado;
- estado e prazos;
- regra de elegibilidade para evidência e decisão;
- histórico de eventos;
- origem e cobertura dos dados;
- opção de consulta direta por ID quando o indexador estiver incompleto.

Para o árbitro, a revisão deve mostrar, antes da assinatura:

- valor bruto;
- taxa e base de cálculo;
- valor líquido;
- `split_bps`;
- parcela do vendedor;
- reembolso do comprador;
- arredondamento/truncamento aplicado;
- efeito do prazo e da expiração.

O envio de um hash de evidência não deve ser descrito como armazenamento da
evidência se o contrato apenas emite o hash em evento.

## 8. Tratamento de dados e falhas

Cada tela deve distinguir:

- carregando;
- sucesso com dados atuais;
- resultado vazio;
- cobertura parcial;
- dados possivelmente atrasados;
- erro temporário de RPC;
- contrato ou rede incompatível;
- transação pendente;
- transação confirmada com falha.

Uma lista vazia não deve significar automaticamente “não existem deals” se a
consulta estiver limitada pela retenção do RPC ou pela cobertura do
indexador.

## 9. Segurança de carteira

- Mostrar rede e conta na revisão da transação.
- Nunca pedir seed phrase, chave privada ou assinatura cega.
- Não pedir aprovações além das necessárias.
- Revalidar carteira, rede e parâmetros antes de enviar.
- Se a carteira mudar durante o fluxo, cancelar a preparação e começar a
  validação novamente.
- Comparar o corpo da transação assinada com o preparado, sem descrever essa
  comparação como validação da assinatura.
- Não confiar em uma resposta visual da carteira como confirmação on-chain.

## 10. Acessibilidade e responsividade

Critérios de release:

- navegação completa por teclado;
- foco visível e ordem de foco lógica;
- títulos e regiões semânticas;
- erros associados aos campos;
- mensagens de estado anunciadas por tecnologias assistivas;
- contraste testado;
- alvos de toque adequados;
- zoom e layout funcional em telas estreitas;
- respeito a `prefers-reduced-motion`;
- conteúdo que não depende apenas de cor;
- testes manuais com leitor de tela nos fluxos críticos.

A conformidade WCAG só deve ser declarada após auditoria documentada; não
inferir conformidade de alguns atributos ARIA ou testes automatizados.

## 11. Critérios de aceite

### Segurança e transação

- [ ] Rede, passphrase, RPC, contrato e carteira são verificados em conjunto.
- [ ] Ativo permitido e decimais são consultados antes da criação.
- [ ] Revisão mostra todos os parâmetros que o usuário assinará.
- [ ] Transações têm estados até confirmação, falha ou resultado desconhecido.
- [ ] Nenhum erro de consulta é apresentado como ausência de dados.
- [ ] A UI não repete transação ambígua automaticamente.

### Produto e UX

- [ ] O usuário entende o papel, próximo passo e consequência de cada ação.
- [ ] O valor e a taxa são apresentados sem conversões não verificadas.
- [ ] Estados de disputa e expiração são explicados antes da assinatura.
- [ ] Erros têm ação de recuperação clara.
- [ ] Layout é testado em desktop e dispositivos móveis reais.

### QA

- [ ] Unit tests para componentes e validações.
- [ ] Testes de integração para os helpers RPC e estados de transação.
- [ ] E2E com mocks para regressão de interface.
- [ ] Fluxos separados com carteira real na Futurenet.
- [ ] Testes de rede errada, troca de conta, timeout, falha e confirmação tardia.
- [ ] Evidências de teste associadas ao commit e à versão implantada.

## 12. Instrumentação de produto

Medir, sem registrar dados pessoais desnecessários:

- taxa de sucesso por etapa do wizard;
- abandono antes da assinatura;
- rejeições da carteira;
- falhas de simulação e submissão;
- tempo até confirmação;
- transações com resultado desconhecido;
- falhas de leitura e cobertura parcial do indexador;
- erros por rede, versão e tipo de carteira.

Não registrar seed phrases, chaves privadas, conteúdo de evidência ou dados
sensíveis em logs, analytics ou eventos.

## 13. Limites desta especificação

Esta especificação define comportamentos desejados para a experiência do
usuário. Ela não demonstra que:

- os contratos estão auditados;
- as transações foram testadas com carteiras reais;
- a rede configurada corresponde à rede da carteira;
- a taxa ou o resultado econômico é sustentável;
- o indexador contém histórico completo;
- os dados foram migrados entre gerações.
