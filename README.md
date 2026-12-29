# KZ CHEATS

Loja e painel administrativo em Node.js, com armazenamento persistente local em JSON.

## Executar localmente

Requer Node.js 18 ou superior.

```bash
npm start
```

Loja: http://localhost:3000  
Painel administrativo: http://localhost:3000/admin

Na primeira inicialização, o terminal mostra o usuário `dono` e uma senha aleatória. Entre no painel e conclua a configuração do autenticador de dois fatores (2FA). Configure a chave Pix antes de receber pedidos.

## Conta do cliente e pedidos

O cliente precisa criar uma conta ou entrar com e-mail e senha antes de comprar. A senha é armazenada como hash com scrypt; o site não grava a senha em texto puro.

A área **Entrar / Meus pedidos** mostra o histórico associado à conta, com código, data, valor, status, chave Pix e entrega quando aprovada. Os pedidos não ficam mais no armazenamento do navegador.

As contas, sessões e pedidos são gravados em `data/db.json`. Para acessar a mesma conta em outro aparelho, os aparelhos precisam acessar a mesma instalação/servidor. Mantenha a pasta `data/` em armazenamento persistente e faça backup privado. Se apagar essa pasta, perderá as contas e os pedidos desse servidor.

## WhatsApp

O número do bot é usado somente para a confirmação de comprovante, com a mensagem `.confirmar CÓDIGO`.

O suporte normal da loja continua no número de atendimento configurado separadamente no servidor e no rodapé.

## Vercel

1. Importe o repositório na Vercel (preset "Other").
2. Crie um Redis (Upstash) em Storage e conecte ao projeto, o que define `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. Defina `ADMIN_PASSWORD` (senha do usuário `dono`, longa) e, para o login Google, `GOOGLE_CLIENT_ID`. No Google Cloud, adicione o endereço do site em "Origens JavaScript autorizadas".

O banco na Vercel começa vazio: o conteúdo de `data/db.json` não é copiado. Localmente continua `npm start`.

## Dados e segredos

A pasta `data/` contém informações operacionais, hashes de senha e sessões. Ela está no `.gitignore` e não deve ser versionada nem compartilhada. Nunca envie `data/db.json` publicamente.
