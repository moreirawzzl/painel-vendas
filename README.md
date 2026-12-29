# KZ CHEATS

Loja e painel administrativo em Node.js, com armazenamento local em JSON.

## Executar localmente

Requer Node.js 18 ou superior.

```bash
npm start
```

Loja: http://localhost:3000  
Painel: http://localhost:3000/admin

Na primeira inicialização, o terminal mostra o usuário `dono` e uma senha aleatória. Entre no painel e conclua a configuração do autenticador de dois fatores (2FA). A chave de configuração do 2FA é exibida na própria tela do painel.

Configure a chave Pix no painel antes de receber pedidos.

## Hospedagem

Este projeto é um servidor Node.js persistente, não um aplicativo Next.js/estático para Vercel. Hospede em um serviço que execute `npm start` e forneça armazenamento persistente para a pasta `data/`. Sem volume persistente, pedidos, produtos, equipe e configurações podem ser perdidos quando a instância for recriada. O servidor respeita a variável `PORT` e escuta em `0.0.0.0`.

## Dados e segredos

A pasta `data/` é criada na primeira inicialização e contém dados operacionais e segredos locais. Ela está no `.gitignore` e não deve ser versionada nem compartilhada. Faça backup seguro e restrito dessa pasta.
