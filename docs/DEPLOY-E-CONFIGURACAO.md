# Configuração externa e deploy

## Google OAuth no Supabase

Use somente o projeto KZ `nfinjfkcwlwqrvgardse`; o Supabase do BOT Paneleiro é separado. A migration SQL desta entrega está bloqueada até a separação das partes KZ e Paneleiro, conforme `docs/INSTALACAO-POWERSHELL.md`.

1. No Google Cloud Console, crie/seleciona o OAuth Client do tipo Web.
2. Use como Authorized redirect URI a URL de callback do Supabase: `https://nfinjfkcwlwqrvgardse.supabase.co/auth/v1/callback`.
3. No Supabase Dashboard → Authentication → Providers → Google, habilite o provider e informe Client ID e Client Secret.
4. Em Authentication → URL Configuration, configure Site URL e Allowed Redirect URLs para incluir `https://SEU-DOMINIO/auth/callback` e `http://localhost:3000/auth/callback`.
5. Use exclusivamente Google para provisionar a equipe. A promoção inicial usa `KZ_OWNER_EMAIL`; convites só são aceitos com email Google verificado.

## TOTP

O site oferece cadastro e verificação de autenticador TOTP, exige AAL2 para as APIs e ações administrativas e solicita um código novo para confirmar/reembolsar. Ative e teste MFA com duas contas de teste antes de distribuir o link.

**Códigos de recuperação de uso único não estão implementados nesta entrega.** Não simulei códigos locais como se elevassem AAL2: um código de recuperação customizado não atualizaria a assurance level emitida pelo Supabase. Antes de produção, escolha um fluxo de recuperação compatível com AAL2 e teste a revogação de fatores/sessões.

## Pix

`KZ_PAYMENT_PROVIDER=manual` é o único adaptador habilitado. O site monta o Pix copia-e-cola com valor em centavos, TXID e CRC16. Comprovante submetido pelo bot ou painel só gera `em_analise`; um admin precisa conferir o extrato bancário, marcar essa confirmação e validar TOTP novamente.

Não existe webhook Pix automático ligado a Efí, Asaas, Mercado Pago ou OpenPix. Não configure `KZ_PAYMENT_PROVIDER` para outro valor sem concluir o adaptador, cadastrar chaves, validar assinatura e consultar a cobrança diretamente no provedor.

## Vercel

- O projeto precisa ser criado no time que controla a loja e ligado ao repositório privado `kz-cheats-store`.
- Framework: Next.js; Node runtime 22; região das funções: São Paulo (`gru1`).
- Adicione em Production, Preview e Development apenas as variáveis necessárias. `SUPABASE_SERVICE_ROLE_KEY`, `KZ_SECRET`, `KZ_CRON_SECRET` e `CRON_SECRET` são secrets server-side. Configure `CRON_SECRET` com o mesmo valor de `KZ_CRON_SECRET`, pois Vercel Cron usa o nome exato `CRON_SECRET` para o cabeçalho `Authorization`.
- `vercel.json` agenda manutenção a cada 5 minutos; a rota valida `Authorization: Bearer $KZ_CRON_SECRET`.
- Não habilite deployments públicos de preview se houver dados reais. Use proteção do ambiente Preview.

## GitHub privado

A integração GitHub disponível nesta sessão não oferece a ação de criar repositório. Com GitHub CLI autenticado, extraia o ZIP, entre na pasta e execute:

```powershell
git init -b main
git add .
git commit -m "KZ CHEATS digital store"
gh repo create moreirawzzl/kz-cheats-store --private --source . --remote origin --push
```

O `.gitignore` exclui `.env*` (com exceção de `.env.example`), `node_modules`, `.next`, `auth/`, credenciais e arquivos de build. Revise `git status` antes do primeiro push.

## Termos, privacidade e operação

As páginas iniciais de Termos, Reembolso e Privacidade são modelos técnicos. Revise com profissional jurídico antes de vender, especialmente descrição do produto digital, compatibilidade, licença, prazo de entrega, exceções legais e direito de arrependimento do art. 49 do CDC. A loja disponibiliza um pedido de exclusão, mas a operação precisa avaliar retenção legal/contábil antes de apagar registros financeiros.
