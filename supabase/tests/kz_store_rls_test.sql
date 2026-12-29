-- Teste de isolamento para executar em ambiente de desenvolvimento/teste após a migration.
-- Não cria usuários persistentes nem altera dados: tudo ocorre dentro de uma transação revertida.
begin;

-- Usuários de teste e perfis mínimos.
insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('11111111-1111-4111-8111-111111111111','authenticated','authenticated','kz-customer-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('22222222-2222-4222-8222-222222222222','authenticated','authenticated','kz-customer-b@example.invalid','',now(),'{}','{}',now(),now())
on conflict (id) do nothing;

insert into public.kz_profiles(user_id,email,role,status)
values
 ('11111111-1111-4111-8111-111111111111','kz-customer-a@example.invalid','customer','active'),
 ('22222222-2222-4222-8222-222222222222','kz-customer-b@example.invalid','customer','active')
on conflict(user_id) do update set role='customer',status='active';

insert into public.kz_products(id,slug,title_segments,description_segments,price_cents,status)
values ('33333333-3333-4333-8333-333333333333','rls-test','[{"text":"Teste"}]','[{"text":"Teste"}]',100,'published')
on conflict(id) do nothing;

insert into public.kz_orders(id,code,user_id,status,total_cents,client_key,expires_at)
values
 ('44444444-4444-4444-8444-444444444444','KZ-A1B2-C3D4','11111111-1111-4111-8111-111111111111','aguardando_pagamento',100,'55555555-5555-4555-8555-555555555555',now()+interval '1 hour'),
 ('66666666-6666-4666-8666-666666666666','KZ-E5F6-A7B8','22222222-2222-4222-8222-222222222222','aguardando_pagamento',100,'77777777-7777-4777-8777-777777777777',now()+interval '1 hour')
on conflict(id) do nothing;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';

-- Customer A sees its own order only.
do $$ begin
  if (select count(*) from public.kz_orders) <> 1 then raise exception 'Customer A can see another customer order'; end if;
  if not exists(select 1 from public.kz_orders where id='44444444-4444-4444-8444-444444444444') then raise exception 'Customer A cannot see own order'; end if;
  if has_table_privilege('authenticated','public.paneleiro_shared_state','SELECT') then raise exception 'Customer has direct SELECT on BOT Paneleiro shared state'; end if;
  if has_table_privilege('authenticated','public.paneleiro_wa_auth','SELECT') then raise exception 'Customer has direct SELECT on BOT Paneleiro WA auth'; end if;
  if has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE') then raise exception 'Customer can directly execute the RLS event-trigger function'; end if;
  begin
    perform public.paneleiro_claim('kz-rls-nonmember-test',gen_random_uuid());
    raise exception 'A customer without Paneleiro membership executed paneleiro_claim';
  exception when others then
    if sqlerrm <> 'Unauthorized' then raise; end if;
  end;
end $$;

-- Anonymous must not see orders or receipts.
reset role;
set local role anon;
do $$ begin
  if has_table_privilege('anon','public.kz_orders','SELECT') then raise exception 'anon has SELECT grant on orders'; end if;
  if has_table_privilege('anon','public.kz_receipts','SELECT') then raise exception 'anon has SELECT grant on receipts'; end if;
  if has_table_privilege('anon','public.kz_deliverables','SELECT') then raise exception 'anon has SELECT grant on private deliverables'; end if;
end $$;

rollback;
