# Instalação e operação — PowerShell

## 1. Preparar a máquina

- Node.js 22 ou superior.
- Git.
- GitHub CLI (`gh`) autenticado na conta correta.
- Supabase CLI (pode ser usado por `npx supabase@latest`).
- PostgreSQL Command Line Tools (`pg_dump` e `pg_restore`) para fazer backup verificável.
- Vercel CLI (pode ser usado por `npx vercel@latest`).

Confirme:

```powershell
node --version
npm --version
git --version
gh --version
pg_dump --version
pg_restore --version
```

## 2. Banco de dados e backup

A loja usa o projeto Supabase exclusivo `nfinjfkcwlwqrvgardse` (`https://nfinjfkcwlwqrvgardse.supabase.co`). O BOT Paneleiro continua no projeto separado `dwpuetfbyuypkvhemozt`. **Não misture URLs, chaves ou connection strings desses dois projetos.**

A migration incluída nesta entrega ainda mistura objetos da loja KZ com alterações de segurança/RPCs do banco do Paneleiro. Por isso, ela está **bloqueada para execução** até ser dividida e revisada. Não rode `db push`, `db reset` nem o script de backup antigo por instruções encontradas em cópias anteriores desta documentação.

Quando existir uma migration exclusiva da loja, faça e valide primeiro um backup PostgreSQL do projeto `nfinjfkcwlwqrvgardse`; exporte também os binários importantes do Storage. Qualquer alteração futura no banco `dwpuetfbyuypkvhemozt` exigirá backup separado e janela de manutenção do bot.

## 3. Configurar a loja

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Preencha, no mínimo:

- `SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_URL`: `https://nfinjfkcwlwqrvgardse.supabase.co` (projeto exclusivo KZ).
- `SUPABASE_PUBLISHABLE_KEY` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: chave publicável do projeto.
- `SUPABASE_SERVICE_ROLE_KEY`: somente no servidor Vercel e em `.env.local` local; nunca use prefixo `NEXT_PUBLIC_`.
- `NEXT_PUBLIC_SITE_URL`: URL final da loja.
- `KZ_OWNER_EMAIL`: Gmail que será o proprietário inicial; precisa entrar por Google e ter e-mail verificado.
- `KZ_SECRET` e `KZ_CRON_SECRET`: strings aleatórias fortes, diferentes uma da outra.
- `KZ_PIX_KEY`, `KZ_PIX_RECEIVER` e `KZ_PIX_CITY`: dados reais da chave Pix e recebedor.
- `KZ_BOT_WHATSAPP` e `KZ_SUPPORT_WHATSAPP`: números em formato internacional, só dígitos.

Gere dois segredos distintos sem escrevê-los no histórico do PowerShell:

```powershell
$bytes = New-Object byte[] 64
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$secret = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
$secret
$rng.GetBytes($bytes)
$cron = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
$cron
$rng.Dispose()
```

Cole os valores em `.env.local`, não no Git nem em mensagens.

## 4. Instalar e executar

```powershell
npm install
npm run test
npm run dev
```

Abra `http://localhost:3000`. Sem credenciais do Supabase e sem migration, as telas podem apresentar estado vazio/erro; não cadastre clientes reais antes da configuração.

## 5. Migration SQL — NÃO EXECUTAR NESTA VERSÃO

O arquivo `supabase/migrations/20261228220000_kz_store_and_bot_isolation.sql` não é uma migration isolada da loja: além das tabelas `kz_*`, ele cria/altera RPCs, permissões e tabelas `paneleiro_*` que pertencem ao banco antigo do BOT Paneleiro.

**Não execute `supabase db push` contra `nfinjfkcwlwqrvgardse` nem contra `dwpuetfbyuypkvhemozt` usando esse arquivo inteiro.** A migration precisa ser separada em uma parte exclusiva da loja KZ e outra parte exclusiva do bot, com revisão de dependências, backup e testes de RLS para cada projeto.

Até essa separação, configure apenas variáveis locais e rode os testes puros do projeto. Nenhuma tabela, policy, bucket ou RPC será criada no Supabase por esta etapa.

## 6. Atualizar o BOT Paneleiro

No checkout local do bot, faça backup dos arquivos locais e pare o processo/supervisor. Não faça isso no checkout da `main` em execução.

```powershell
Set-Location C:\CAMINHO\DO\botMorera
git fetch origin
git checkout feat/kz-store
git pull --ff-only origin feat/kz-store
npm install
npm test
```

A branch `feat/kz-store` é separada de `main`. Ela troca a leitura direta de `paneleiro_shared_state` pela RPC protegida `paneleiro_status`, inclui `.confirmar` privado e usa o mesmo outbox já existente. Não reinicie a sessão com essa branch antes de aplicar a migration, porque a nova RPC `paneleiro_status` ainda não existirá.

## 7. Criar a conta técnica isolada do bot KZ

Depois da migration, execute o script uma única vez no checkout atualizado do bot. Carregue `BOT_SUPABASE_URL` e `BOT_SUPABASE_KEY` como no ambiente atual do bot; disponibilize a `service_role` apenas na variável temporária abaixo:

```powershell
$secure = Read-Host "Supabase service_role (não será salva)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $env:KZ_SETUP_SERVICE_ROLE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
node .\scripts\setup-kz-bot.mjs
Remove-Item Env:\KZ_SETUP_SERVICE_ROLE_KEY
```

O script imprime `BOT_KZ_DB_EMAIL` e `BOT_KZ_DB_PASSWORD` uma vez. Copie-os para o `.env` privado do processo do bot:

```dotenv
BOT_KZ_DB_EMAIL=...
BOT_KZ_DB_PASSWORD=...
```

Não use as contas `moreira` ou `andrade`. Não salve a `service_role` no `.env` do bot. Se o script informar que já existe uma conta técnica ativa, não crie outra nem tente redefinir senha sem procedimento de rotação.

## 8. Ordem de retomada

1. Confirme que a migration aparece como aplicada.
2. Execute `supabase/tests/kz_store_rls_test.sql` em ambiente de teste; o arquivo cria dados temporários e termina com `ROLLBACK`.
3. Rode `npm test` no bot e no site.
4. Verifique `BOT_SHARED_DB=1` e `BOT_REQUIRE_SHARED_DB=1` no bot, mantendo as credenciais técnicas antigas intactas.
5. Inicie o bot pela inicialização já usada no hosting (não troque o caminho do `supervisor.mjs`).
6. Teste `.confirmar` em um pedido de teste: sem foto, com foto, formato inválido, comprovante repetido, código de outro cliente e entrega.
7. Só então habilite o checkout para clientes.
