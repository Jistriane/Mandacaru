# Roteiro funcional Futurenet (preparatório)

**Estado:** roteiro local preparado; execução on-chain não autorizada. Não enviar
transações nem usar mainnet.

## Pré-condições para uma futura execução autorizada

- Autorização explícita para a execução específica e rede Futurenet.
- Responsável, carteiras de teste, endereços de contratos e token: **[VERIFICAR]**.
- Confirmar admin e configuração por leitura antes de qualquer escrita.
- Definir o resultado esperado de cada etapa; interromper em divergência.
- Registrar para cada operação: horário UTC, rede, ledger, hash da transação,
  estado esperado/observado e responsável. Não registrar chaves privadas.
- Após timeout ou resposta ambígua, consultar estado e histórico antes de qualquer
  repetição; não repetir uma escrita às cegas.

## Sequências de validação

1. **Fluxo principal:** create → fund → deliver → release. Após cada transição,
   confirmar estado/evento e registrar a evidência; atores e valores são
   **[VERIFICAR]**.
2. **Cancelamento e expiração:** executar como cenários separados, registrar
   pré-condições, estado terminal e evidências; caminhos e parâmetros são
   **[VERIFICAR]**.
3. **Disputa:** abrir caso, anexar evidência, registrar decisão e validar
   expiração do caso; papéis, janela e resultado esperado são **[VERIFICAR]**.
4. **Frontend:** conectar somente carteira de teste autorizada, comparar estado e
   eventos exibidos com leituras do contrato e registrar falhas sem repetir
   operações de escrita.

Este roteiro não comprova execução, não substitui aprovação operacional e não
autoriza qualquer transação. As regressões locais existentes são evidência
separada e não validam comportamento on-chain.
