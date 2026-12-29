import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function GET(request:NextRequest){
  const secret=process.env.CRON_SECRET ?? process.env.KZ_CRON_SECRET;
  if(!secret||request.headers.get('authorization')!==`Bearer ${secret}`)return NextResponse.json({error:'Unauthorized'},{status:401});
  const admin=createAdminSupabase();
  const [{data:expired,error:expireError},{data:pruned,error:pruneError}]=await Promise.all([
    admin.rpc('kz_cancel_expired_orders'),admin.rpc('kz_prune_events'),
  ]);
  if(expireError||pruneError)return NextResponse.json({error:'Maintenance não concluída.'},{status:500});
  return NextResponse.json({expiredOrders:expired,retention:pruned});
}
