# KZ CHEATS

Loja KZ CHEATS com catálogo, prévia de produtos, checkout Pix, conta do cliente e página **Meus pedidos**. O painel administrativo mantém autenticação reforçada com Argon2id, TOTP, códigos de recuperação e sessões revogáveis.

## Executar

Requer Node.js 18 ou superior.

```bash
npm install
npm start
```

Loja: `http://localhost:3000`  
Painel: `http://localhost:3000/admin`  
Meus pedidos: `http://localhost:3000/meus-pedidos`

Na primeira inicialização, o terminal mostra a senha inicial do usuário `dono`. Copie-a e guarde-a em local seguro: depois da migração para Argon2id ela não será exibida novamente.

## Segurança obrigatória

Defina `NODE_ENV=production` quando o servidor estiver atrás de HTTPS. Antes de configurar o autenticador, gere uma chave estável de 32 bytes em Base64:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Configure o resultado como `KZ_AUTH_ENCRYPTION_KEY` nas variáveis privadas do servidor. Não perca nem troque essa chave sem um procedimento de rotação: ela protege os segredos TOTP armazenados. Para login Google opcional, configure também `GOOGLE_CLIENT_ID`.

O primeiro acesso administrativo exige configuração de TOTP. Os códigos de recuperação são mostrados uma única vez. A alteração de senha exige a senha atual e um código 2FA novo.

## Clientes, pedidos e vídeos

As senhas de clientes usam Argon2id; hashes antigos em scrypt são atualizados após um login bem-sucedido. Contas, pedidos e sessões ficam em `data/db.json`.

Vídeos originais MP4, MOV ou WEBM (até 200 MB) são guardados em `data/videos/` e reproduzidos sem recompressão. A página de produto abre a descrição e o vídeo completo. O player oculta os controles comuns de download, mas não é possível impedir gravação de tela ou extração técnica de um vídeo reproduzido no navegador.

Mantenha `data/` em armazenamento persistente e faça backups privados. Não publique nem apague essa pasta: ela contém contas, pedidos, sessões e comprovantes. O `.gitignore` exclui esses dados do Git.

O suporte normal da loja é separado do BOT, que recebe exclusivamente a mensagem de confirmação `.confirmar CÓDIGO`.

## Hospedagem

Este projeto usa um servidor Node.js persistente e armazenamento em disco. Hospede em um serviço Node/VPS com volume persistente e mantenha uma única instância enquanto utilizar o banco JSON local. Não considere o projeto pronto para Vercel serverless sem migração específica do armazenamento, dos vídeos e das sessões.

Consulte [SECURITY.md](SECURITY.md) para o baseline de segurança e limitações conhecidas.
