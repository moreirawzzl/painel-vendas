# KZ CHEATS

Loja e painel administrativo em Node.js, com armazenamento persistente local em JSON.

## Executar localmente

Requer Node.js 18 ou superior.

```bash
npm install
npm start
```

Loja: http://localhost:3000  
Login da equipe: http://localhost:3000/login  
Painel administrativo: http://localhost:3000/admin

Na primeira inicialização, o terminal mostra o usuário `dono` e uma senha aleatória. Entre no painel e conclua a configuração do autenticador de dois fatores (2FA). Configure a chave Pix antes de receber pedidos.

## Conta do cliente e pedidos

O cliente precisa criar uma conta ou entrar com e-mail e senha antes de comprar. Novas senhas são armazenadas com Argon2id. Contas antigas com hash scrypt são migradas automaticamente para Argon2id após o próximo login correto.

A área **Entrar / Meus pedidos** mostra o histórico associado à conta, com código, data, valor, status, chave Pix e entrega quando aprovada. Os pedidos não ficam mais no armazenamento do navegador.

## Produtos e vídeos de prévia

No painel, cada anúncio tem título, descrição, preço e arquivo de prévia. Aceita MP4, MOV e WEBM de até 200 MB. O servidor guarda o arquivo original inteiro em `data/videos/`, sem recortar nem recomprimir. As imagens usadas nos cartões são apenas miniaturas; ao clicar no cartão, a loja abre a descrição e reproduz o vídeo completo em um player com `object-fit: contain`.

O player esconde os controles de download nos navegadores compatíveis e bloqueia o menu de contexto comum. Isso desencoraja downloads casuais, mas não impede tecnicamente a captura de tela ou a extração do arquivo por alguém com conhecimento técnico: todo vídeo reproduzido no navegador precisa ser enviado ao aparelho.

As contas, sessões, pedidos e vídeos são mantidos na pasta `data/`. Para acessar a mesma conta em outro aparelho, os aparelhos precisam acessar a mesma instalação/servidor. Mantenha a pasta `data/` em armazenamento persistente e faça backup privado. Se apagar essa pasta, perderá as contas e os pedidos desse servidor.

## WhatsApp

O número do bot é usado somente para a confirmação de comprovante, com a mensagem `.confirmar CÓDIGO`.

O suporte normal da loja continua no número de atendimento configurado separadamente no servidor e no rodapé.

## Hospedagem

Este projeto é um servidor Node.js persistente, não um aplicativo Next.js/estático para Vercel. Hospede em um serviço que execute `npm start` e forneça armazenamento persistente para a pasta `data/`. Sem volume persistente, pedidos, produtos, contas, equipe e configurações podem ser perdidos quando a instância for recriada. O servidor respeita a variável `PORT` e escuta em `0.0.0.0`.

## Acesso administrativo e segurança

O acesso da equipe fica em **/login** (e também em **/admin**). O painel exige senha e TOTP para todos os administradores. No primeiro acesso, o administrador configura Google Authenticator, Microsoft Authenticator ou outro aplicativo TOTP compatível. A configuração termina somente após validar um código válido.

Depois da configuração inicial, o servidor apresenta **10 códigos de recuperação uma única vez**. Cada código é descartável. Guarde-os fora do computador usado para entrar no painel.

### Segredos obrigatórios

Configure no ambiente do servidor, antes de liberar o painel:

- `NODE_ENV=production`
- `KZ_AUTH_ENCRYPTION_KEY`: chave aleatória de 32 bytes em Base64. Gere com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`.
- `GOOGLE_CLIENT_ID`: somente quando o login Google estiver habilitado.

Também pode usar um arquivo `.env` privado, pois o projeto carrega `dotenv`. **Nunca** envie esse arquivo ao GitHub. Faça backup seguro da chave `KZ_AUTH_ENCRYPTION_KEY`: sem ela, os segredos TOTP criptografados deixam de poder ser lidos. Não troque a chave sem um procedimento de recriptografia.

Na primeira inicialização/migração, a senha aleatória inicial do usuário `dono` é exibida no log uma única vez. Copie-a e guarde-a. Senhas administrativas legadas são migradas para Argon2id; segredos TOTP antigos são criptografados com AES-256-GCM quando a chave estiver configurada.

As sessões administrativas são persistidas somente como hashes de tokens aleatórios, expiram em 8 horas e podem ser revogadas individualmente ou em todos os dispositivos. Em produção, o cookie usa o prefixo `__Host-`, `HttpOnly`, `Secure` e `SameSite=Strict`. A autenticação limita tentativas, vincula o desafio 2FA ao IP e navegador que iniciou o login e impede reutilizar o mesmo passo TOTP. Na aba **Segurança**, o administrador pode alterar sua senha com reautenticação TOTP; a operação encerra todas as sessões.

### Atualização

Após atualizar o código, rode `npm install` para instalar as dependências de segurança e configure as variáveis acima no painel de hospedagem. Não apague nem substitua `data/db.json`; ele contém os usuários, pedidos e as sessões persistentes. O servidor bloqueia o login administrativo quando a chave de criptografia não está configurada.

**Limite arquitetural atual:** os dados continuam em JSON local e o rate limit persistente é adequado a uma única instância do servidor. Para múltiplas instâncias ou alta disponibilidade, é necessário migrar autenticação e rate limit para banco de dados compartilhado/Redis. O login dos clientes da loja é separado do login administrativo; o 2FA descrito acima é obrigatório para a equipe. O cadastro de clientes ainda não possui confirmação de e-mail nem 2FA opcional; não apresente esses recursos como disponíveis.

## Dados e segredos

A pasta `data/` contém informações operacionais, hashes de senha e sessões. Ela está no `.gitignore` e não deve ser versionada nem compartilhada. Nunca envie `data/db.json` publicamente.
