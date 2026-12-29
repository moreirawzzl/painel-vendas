# Estado real desta entrega

## Incluído no repositório
- Vitrine pública sem login obrigatório, grade de produtos, produto em destaque, cards responsivos e prévias em frames.
- Login Google/Supabase SSR, perfis, convites de equipe, checagem AAL2 e setup/verificação TOTP.
- Checkout Pix manual, pedidos, expiração, recibos privados, painel administrativo, auditoria e download privado após confirmação.
- Editor de produto/tema, upload de mídia, equipe, exportação CSV, páginas legais e solicitação LGPD.
- Integração opcional `.confirmar` no privado do bot com validação de conteúdo do comprovante e worker de entrega.
- `.gitignore` bloqueia `.env*` (exceto `.env.example`), dependências e saídas de build.

## Testes efetivamente rodados
`node --test test/*.test.mjs`: **4 testes passaram, 0 falharam** — transições de pedido, CSV contra fórmula, payload Pix/CRC16 e assinatura/tamanho de comprovante.

Não foi executado build Next.js nem `tsc --noEmit`; dependências ainda precisam ser instaladas e verificadas num ambiente com acesso ao npm. Também não foram realizados testes com Google OAuth/TOTP real nem uma sessão Baileys de produção.

## Banco e serviços externos
- O projeto Supabase exclusivo KZ é `nfinjfkcwlwqrvgardse`. O banco Paneleiro `dwpuetfbyuypkvhemozt` permanece separado.
- **Nenhuma migration foi aplicada.** A migration presente no ZIP mistura objetos da loja com alterações no banco do BOT Paneleiro e foi deliberadamente excluída do diretório executável de migrations. Leia `supabase/migrations/README.md`.
- Nenhuma tabela, policy, bucket ou RPC remota foi criada/modificada neste envio.
- Backup `pg_dump` não foi executado nesta sessão; faça backup antes de qualquer migration.
- Pix automático não está integrado. Apenas manual; a confirmação depende da conferência do extrato.
- Recovery codes TOTP não estão implementados.
- Projeto Vercel não foi criado: a API do time retornou HTTP 402 `resource_creation_blocked` por limite Fair Use. Não houve deploy nem cobrança alterada.

## Integração com BOT Paneleiro
A integração está no repositório da loja como código auxiliar; ela não altera nem publica o bot. A branch `feat/kz-store` do BOT Paneleiro continua separada de `main`. Não reinicie o bot com a integração até existir uma migration revisada para cada banco, backup e testes de RLS.

A entrega por WhatsApp não é exatamente-uma-vez de ponta a ponta. Quando o estado do envio fica ambíguo, a tarefa deve ir para revisão, sem retry automático que possa duplicar o arquivo. O cliente também pode baixar o arquivo pelo site após pagamento confirmado.

## Antes de vender
Revise os termos e a política de privacidade com a identificação do fornecedor, configure segredos somente no painel do host, conecte Google OAuth, conclua o banco com migrations separadas, rode typecheck/build e teste pedidos completos com contas de teste.
