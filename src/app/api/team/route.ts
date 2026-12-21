import {nativeResponseJson} from '@/lib/api/native-response';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeTeamOverview} from '@/lib/db/repository/native-team';

export const maxDuration=60;

/** Team panel: my team members with their client counts. */
export async function GET(){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await nativeTeamOverview(getNativeDatabase(),session.user.id),{headers:{'Cache-Control':'private, no-store'}});}
 catch(e){if(!(e instanceof NativeDirectoryError))console.error('[team]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load your team'},{status:e instanceof NativeDirectoryError?e.status:500});}
}
