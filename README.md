# KZ CHEATS — loja digital

Loja de produtos digitais com vitrine pública, login Google, checkout Pix manual, painel administrativo, autenticação TOTP e integração opcional com o BOT Paneleiro.

## Stack
- Next.js App Router + TypeScript estrito + Tailwind CSS.
- Supabase Auth/Postgres/Storage com RLS e RPCs.
- Pix copia-e-cola no modo **manual**: comprovante não confirma pagamento; a equipe precisa conferir o extrato.
- Entrega digital por link assinado privado e integração opcional com WhatsApp.

## Começar localmente (Windows PowerShell)
```powershell
Copy-Item .env.example .env.local
# Edite .env.local com as credenciais exclusivas da loja.
npm install
npm test
npm run dev
```

Use Node.js 22 ou superior. Não use `npm ci` até existir um `package-lock.json` gerado e revisado.

## Supabase
O projeto exclusivo da loja é `nfinjfkcwlwqrvgardse` (São Paulo). O Supabase do BOT Paneleiro é separado: não misture URLs, chaves ou credenciais.

**A migration original não foi publicada no diretório executável de migrations.** Ela mistura criação da loja KZ com mudanças de permissões/RPCs no banco do Paneleiro. Veja `supabase/migrations/README.md` e `docs/STATUS-E-LIMITACOES.md`. Nenhuma migration foi aplicada por este envio.

## Estrutura
- `app/`: vitrine, produto, checkout, conta, APIs e painel.
- `components/`: cards de produto, prévias, equipe, pedidos e formulários.
- `lib/`: autenticação, validação, Pix, Supabase e controles de segurança.
- `bot-integration/`: recebimento privado de comprovantes e worker de entrega para o bot.
- `supabase/tests/`: teste de isolamento/RLS, para usar depois de existir uma migration revisada.
- `docs/`: instalação, deploy, configuração e limitações conhecidas.

## Antes de produção
1. Separar e revisar a migration KZ da migration do Paneleiro, com backups independentes.
2. Aplicar a migration KZ somente no projeto `nfinjfkcwlwqrvgardse` após testes RLS.
3. Configurar Google OAuth, TOTP/AAL2, segredos server-side, chave Pix e WhatsApp.
4. Executar build/typecheck e testes ponta a ponta.
5. Configurar o projeto Vercel e variáveis secretas; não publicar `.env.local`.

As páginas legais são modelos iniciais e devem ser completadas com a identificação real do fornecedor antes de abrir vendas.
