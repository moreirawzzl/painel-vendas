import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { assertSameOrigin } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

const schema=z.object({type:z.enum(['access','correction','deletion']),reason:z.string().trim().max(1000).optional()});
export async function POST(request:NextRequest){
  const originError=assertSameOrigin(request);if(originError)return originError;
  const current=await getCurrentUser();if(!current)return NextResponse.json({login:true},{status:401});
  const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:'Solicitação inválida.'},{status:400});
  const admin=createAdminSupabase();
  const {data,error}=await admin.from('kz_privacy_requests').insert({user_id:current.user.id,request_type:parsed.data.type,reason:parsed.data.reason??null}).select('id,status,created_at').single();
  if(error)return NextResponse.json({error:'Já existe uma solicitação pendente ou não foi possível registrar.'},{status:409});
  if(parsed.data.type==='deletion') await admin.from('kz_profiles').update({status:'pending_deletion',updated_at:new Date().toISOString()}).eq('user_id',current.user.id);
  await admin.from('kz_audit_log').insert({actor_user_id:current.user.id,action:'privacy.requested',entity_type:'privacy_request',entity_id:data.id,metadata:{type:parsed.data.type}});
  return NextResponse.json({ok:true,request:data});
}
