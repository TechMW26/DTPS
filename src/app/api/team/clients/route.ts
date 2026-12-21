import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeUserClientList} from '@/lib/db/repository/native-user-client-list';

export const maxDuration=60;

/** Team panel: one team member's clients, exactly as on that member's own My Clients page. */
export async function GET(r:NextRequest){
 try{
  const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});
  const memberId=r.nextUrl.searchParams.get('memberId')||'';if(!/^[a-f0-9]{24}$/i.test(memberId))return nativeResponseJson({error:'Choose a team member'},{status:400});
  const params=new URLSearchParams();params.set('viewAs',memberId);
  for(const key of ['status','search','page','limit'])if(r.nextUrl.searchParams.get(key))params.set(key,r.nextUrl.searchParams.get(key)!);
  return nativeResponseJson(await nativeUserClientList(getNativeDatabase(),session.user.id,params),{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){if(!(e instanceof NativeDirectoryError))console.error('[team-clients]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load clients'},{status:e instanceof NativeDirectoryError?e.status:500});}
}
