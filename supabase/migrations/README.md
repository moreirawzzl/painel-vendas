# Migrations Supabase — bloqueio de segurança

O ZIP original contém uma migration chamada `20261228220000_kz_store_and_bot_isolation.sql`. Ela **não foi copiada para este diretório executável** porque mistura duas áreas de impacto:

1. criação das tabelas, funções, políticas e buckets da loja KZ;
2. alterações de permissões/RPCs/tabelas do BOT Paneleiro no projeto compartilhado do bot.

O projeto correto da loja é `nfinjfkcwlwqrvgardse`; o banco do BOT Paneleiro é `dwpuetfbyuypkvhemozt`. Nunca aponte a mesma migration/connection string para os dois.

Antes de habilitar migrations:
- dividir o SQL em uma migration KZ e uma alteração independente do bot;
- revisar cada função SECURITY DEFINER, grants, RLS, triggers e índices;
- fazer `pg_dump` verificável e exportar Storage separadamente;
- aplicar/testar a migration KZ em ambiente de desenvolvimento;
- executar `supabase/tests/kz_store_rls_test.sql`;
- só depois agendar uma janela de manutenção para o bot e qualquer alteração no banco compartilhado.

**Não execute `supabase db push` com a migration mista do ZIP.** Nenhuma tabela ou policy remota foi criada por este commit.
