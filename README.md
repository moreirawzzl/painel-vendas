# KZ CHEATS

Loja e painel administrativo em Node.js, com armazenamento persistente local em JSON.

## Executar localmente

Requer Node.js 22.12 ou superior.

```bash
npm install
npm start
```

Loja: http://localhost:3000  
Painel da equipe: http://localhost:3000/painel

Entre no painel com uma conta Google previamente autorizada em `OWNER_EMAILS` ou cadastrada na equipe. O login não usa senha local nem a rota `/admin`. Na primeira entrada, configure o autenticador dentro do painel; ele será solicitado apenas em operações sensíveis. Configure a chave Pix antes de receber pedidos.

## Conta do cliente e pedidos

O cliente entra com e-mail e senha ou com o Google. Nos dois casos, a sessão só é criada depois que ele digita o código de 6 números enviado ao seu e-mail. A senha é armazenada como hash com scrypt; o site não grava a senha em texto puro.

O envio do código e o login Google usam o [Descope](https://www.descope.com). Defina `DESCOPE_PROJECT_ID` (e `NEXT_PUBLIC_DESCOPE_BASE_URL`, se não for o endereço padrão). No painel do Descope, em Authentication Methods, ative **OTP** e **Social Login (OAuth) > Google**. Em Project Settings, inclua o domínio público da loja em **Approved Domains**; o servidor envia como retorno `https://SEU-DOMINIO/api/customer/google/callback`. O domínio precisa ser autorizado para o Descope aceitar a inicialização do OAuth. Sem essas configurações, a loja abre, mas a autenticação Google não inicia.

Limites: 5 erros por código, 1 minuto entre envios e 5 envios por e-mail a cada 15 minutos. A lógica fica em `customer-auth.mjs`; rode os testes com `npm test`.

A área **Entrar / Meus pedidos** mostra o histórico associado à conta, com código, data, valor, status, chave Pix e entrega quando aprovada. Os pedidos não ficam mais no armazenamento do navegador.

As contas, sessões e pedidos são gravados em `data/db.json`. Para acessar a mesma conta em outro aparelho, os aparelhos precisam acessar a mesma instalação/servidor. Mantenha a pasta `data/` em armazenamento persistente e faça backup privado. Se apagar essa pasta, perderá as contas e os pedidos desse servidor.

## Pagamento com Mercado Pago

Sem chaves, a loja usa o Pix manual (comprovante no WhatsApp). Com as duas chaves abaixo no servidor, as compras novas passam para o Mercado Pago (Pix e cartão) e a entrega é liberada automaticamente.

1. Em [Suas integrações](https://www.mercadopago.com.br/developers/panel/app), crie uma aplicação para Checkout Pro e copie o **Access Token de produção**.
2. Na mesma aplicação, abra Webhooks > Configurar notificações > Modo produtivo. Cole o endereço mostrado no painel da loja, em Pagamentos (`https://SEU-SITE/api/mercadopago/webhook`), marque o evento **Pagamentos**, salve e copie a **assinatura secreta**.
3. Na Vercel, em Settings > Environment Variables (Production), crie `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`, marcando as duas como sensíveis, e publique de novo.
4. No painel da loja, em Pagamentos, clique em **Testar conexão**. Depois faça uma compra real de valor baixo e devolva o dinheiro pelo Mercado Pago.

Nunca coloque as chaves no código nem as envie por mensagem.

Como funciona (`payments.mjs`): o preço vem sempre do servidor; o aviso do Mercado Pago só vale com assinatura correta, e o pagamento é lido na API antes de liberar a entrega. O botão "Já paguei" consulta a API se o aviso atrasar. Pagamento com valor diferente ou em duplicidade aparece com ⚠ no histórico do painel. Estorno total ou contestação retira a entrega de Meus pedidos; estorno parcial não. Produtos de exemplo não podem ser comprados com o Mercado Pago ligado.

## WhatsApp

O número do bot é usado somente para a confirmação de comprovante, com a mensagem `.confirmar CÓDIGO`.

O suporte normal da loja continua no número de atendimento configurado separadamente no servidor e no rodapé.

## Vercel

1. Importe o repositório na Vercel (preset "Other").
2. Crie um Redis (Upstash) em Storage e conecte ao projeto, o que define `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. Para o login Google da equipe no painel, defina `GOOGLE_CLIENT_ID`. No Google Cloud, adicione o domínio de produção em "Origens JavaScript autorizadas".
4. Conecte o Descope ao projeto e ative os métodos citados em "Conta do cliente". Se usar domínio próprio, defina `SITE_ORIGIN` com o endereço oficial, por exemplo `https://sualoja.com`.

Para conceder acesso de proprietário ao painel, defina `OWNER_EMAILS` (separe vários por vírgula) junto com `GOOGLE_CLIENT_ID`. Outros integrantes podem ser adicionados pela seção Equipe. O servidor valida o token Google e só cria uma sessão para e-mails cadastrados. O endereço `/admin` retorna 404; o painel fica em `/painel`. As rotas de API continuam protegidas por sessão no servidor — ocultar um caminho não substitui autorização.

O banco na Vercel começa vazio: o conteúdo de `data/db.json` não é copiado. Localmente continua `npm start`.

## Dados e segredos

A pasta `data/` contém informações operacionais, hashes de senha e sessões. Ela está no `.gitignore` e não deve ser versionada nem compartilhada. Nunca envie `data/db.json` publicamente.
