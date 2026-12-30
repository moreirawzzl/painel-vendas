# KZ CHEATS

Loja e painel administrativo em Node.js, com armazenamento persistente local em JSON.

## Executar localmente

Requer Node.js 22.12 ou superior.

```bash
npm install
npm start
```

Loja: http://localhost:3000  
Painel administrativo: http://localhost:3000/admin

Na primeira inicialização, o terminal mostra o usuário `dono` e uma senha aleatória. Entre no painel e conclua a configuração do autenticador de dois fatores (2FA). Configure a chave Pix antes de receber pedidos.

## Conta do cliente e pedidos

O cliente entra com e-mail e senha ou com o Google. Nos dois casos, a sessão só é criada depois que ele digita o código de 6 números enviado ao seu e-mail. A senha é armazenada como hash com scrypt; o site não grava a senha em texto puro.

O envio do código e o login Google usam o [Descope](https://www.descope.com). Defina `DESCOPE_PROJECT_ID` (e `NEXT_PUBLIC_DESCOPE_BASE_URL`, se não for o endereço padrão). No painel do Descope, em Authentication Methods, ative **OTP** e **Social Login (OAuth) > Google**. O retorno do Google é `/api/customer/google/callback`. Sem essa configuração, a loja abre, mas ninguém consegue entrar ou criar conta.

Limites: 5 erros por código, 1 minuto entre envios e 5 envios por e-mail a cada 15 minutos. A lógica fica em `customer-auth.mjs`; rode os testes com `npm test`.

A área **Entrar / Meus pedidos** mostra o histórico associado à conta, com código, data, valor, status, chave Pix e entrega quando aprovada. Os pedidos não ficam mais no armazenamento do navegador.

As contas, sessões e pedidos são gravados em `data/db.json`. Para acessar a mesma conta em outro aparelho, os aparelhos precisam acessar a mesma instalação/servidor. Mantenha a pasta `data/` em armazenamento persistente e faça backup privado. Se apagar essa pasta, perderá as contas e os pedidos desse servidor.

## WhatsApp

O número do bot é usado somente para a confirmação de comprovante, com a mensagem `.confirmar CÓDIGO`.

O suporte normal da loja continua no número de atendimento configurado separadamente no servidor e no rodapé.

## Vercel

1. Importe o repositório na Vercel (preset "Other").
2. Crie um Redis (Upstash) em Storage e conecte ao projeto, o que define `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. Defina `ADMIN_PASSWORD` (senha do usuário `dono`, longa) e, para o login Google da equipe no painel, `GOOGLE_CLIENT_ID`. No Google Cloud, adicione o endereço do site em "Origens JavaScript autorizadas".
4. Conecte o Descope ao projeto e ative os métodos citados em "Conta do cliente". Se usar domínio próprio, defina `SITE_ORIGIN` com o endereço oficial, por exemplo `https://sualoja.com`.

Para dar acesso total ao painel a um e-mail sem escrevê-lo no código, defina `OWNER_EMAILS` (separe vários por vírgula) junto com `GOOGLE_CLIENT_ID`.

O banco na Vercel começa vazio: o conteúdo de `data/db.json` não é copiado. Localmente continua `npm start`.

## Dados e segredos

A pasta `data/` contém informações operacionais, hashes de senha e sessões. Ela está no `.gitignore` e não deve ser versionada nem compartilhada. Nunca envie `data/db.json` publicamente.
