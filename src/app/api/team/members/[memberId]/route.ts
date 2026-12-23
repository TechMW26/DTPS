import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeTeamMemberProfile} from '@/lib/db/repository/native-team';

export const maxDuration=60;
type Context={params:Promise<{memberId:string}>};

/** My Team: a team member's profile page, read only. Only people in my team. */
export async function GET(_r:NextRequest,c:Context){
 try{
  const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});
  return nativeResponseJson(await nativeTeamMemberProfile(getNativeDatabase(),session.user.id,(await c.params).memberId),{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){if(!(e instanceof NativeDirectoryError))console.error('[team-member]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load team member'},{status:e instanceof NativeDirectoryError?e.status:500});}
}
