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

## Produtos e vídeos de prévia

No painel, cada anúncio tem título, descrição, preço e arquivo de prévia. Aceita MP4, MOV e WEBM de até 200 MB. O servidor guarda o arquivo original inteiro em `data/videos/`, sem recortar nem recomprimir. As imagens usadas nos cartões são apenas miniaturas; ao clicar no cartão, a loja abre a descrição e reproduz o vídeo completo em um player com `object-fit: contain`.

O player esconde os controles de download nos navegadores compatíveis e bloqueia o menu de contexto comum. Isso desencoraja downloads casuais, mas não impede tecnicamente a captura de tela ou a extração do arquivo por alguém com conhecimento técnico: todo vídeo reproduzido no navegador precisa ser enviado ao aparelho.

As contas, sessões, pedidos e vídeos são mantidos na pasta `data/`. Para acessar a mesma conta em outro aparelho, os aparelhos precisam acessar a mesma instalação/servidor. Mantenha a pasta `data/` em armazenamento persistente e faça backup privado. Se apagar essa pasta, perderá as contas e os pedidos desse servidor.

## WhatsApp

O número do bot é usado somente para a confirmação de comprovante, com a mensagem `.confirmar CÓDIGO`.

O suporte normal da loja continua no número de atendimento configurado separadamente no servidor e no rodapé.

## Hospedagem

Este projeto é um servidor Node.js persistente, não um aplicativo Next.js/estático para Vercel. Hospede em um serviço que execute `npm start` e forneça armazenamento persistente para a pasta `data/`. Sem volume persistente, pedidos, produtos, contas, equipe e configurações podem ser perdidos quando a instância for recriada. O servidor respeita a variável `PORT` e escuta em `0.0.0.0`.

## Dados e segredos

A pasta `data/` contém informações operacionais, hashes de senha e sessões. Ela está no `.gitignore` e não deve ser versionada nem compartilhada. Nunca envie `data/db.json` publicamente.
