import {nativeResponseJson} from '@/lib/api/native-response';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeTeamMe} from '@/lib/db/repository/native-team';

/** Sidebar: does this staff member have a team panel? */
export async function GET(){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await nativeTeamMe(getNativeDatabase(),session.user.id),{headers:{'Cache-Control':'private, no-store'}});}
 catch(e){return nativeResponseJson({position:null,hasTeam:false},{status:e instanceof NativeDirectoryError?200:500});}
}
