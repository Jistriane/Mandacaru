# Binding local de receipt_token

Gerado a partir do código local, que continha alterações não commitadas. Não
contém ID de contrato nem configuração de rede; a UI não usa este pacote.
Este resultado não prova implantação, equivalência com qualquer contrato
implantado ou funcionamento on-chain. O binding histórico é independente.
O WASM não é incluído no pacote.

## Evidência e regeneração

Ferramentas usadas: stellar 28.0.0, rustc 1.100.0, cargo 1.100.0. Para
reproduzir a geração sem modificar o binding histórico, execute na raiz com
um diretório temporário novo:

```sh
tmp_dir=$(mktemp -d)
CARGO_TARGET_DIR="$tmp_dir/target" CARGO_NET_OFFLINE=true stellar contract build --locked --package receipt_token --out-dir "$tmp_dir/wasm"
sha256sum "$tmp_dir/wasm/receipt_token.wasm"
env -u STELLAR_CONTRACT_ID -u STELLAR_RPC_URL -u STELLAR_RPC_HEADERS -u STELLAR_NETWORK_PASSPHRASE -u STELLAR_NETWORK stellar contract bindings typescript --wasm "$tmp_dir/wasm/receipt_token.wasm" --output-dir "$tmp_dir/receipt_token"
```

Compare os arquivos gerados antes de atualizar este pacote. A geração não
valida um contrato implantado; descarte o diretório temporário quando não for
mais necessário.

O build produziu WASM otimizado de 8581 bytes e SHA256
`6ec63d149da468b05e0d8bf40aefb2af63e993eb2b540f6a479d890a3067df1c`.
O gerador informou `Loading contract spec from file...` e `Generated!`.
Foram preservados sem edição `src/index.ts`, `package.json` e
`tsconfig.json`; não foi instalado nenhum pacote.

## Verificações

- `app/node_modules/.bin/tsc --project app/src/contracts/generated-local/receipt_token/tsconfig.json --noEmit`:
  saída vazia, sucesso.
- `npm --prefix app run test:run -- src/contracts/generated-local/receipt_token/receipt_token.test.ts`:
  1 arquivo e 1 teste passaram. O teste inspeciona a spec do client e
  intercepta a montagem antes de criar transação; não prova execução.
- `npm --prefix app run lint` e `npm --prefix app run build`: passaram. O
  código gerado é excluído do lint e da compilação principal, pois os imports
  do gerador não são compatíveis com `verbatimModuleSyntax`; o build verifica
  sua tipagem separadamente com o comando acima. O build mantém avisos sobre
  tamanho de chunk e import dinâmico.

Nenhuma operação on-chain foi realizada.
