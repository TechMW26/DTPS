import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeRmJourney} from '@/lib/db/repository/native-rm';

export const maxDuration=60;

/** Team panel: the full journey of one of my team's clients. View only. */
export async function GET(_r:NextRequest,c:{params:Promise<{clientId:string}>}){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await nativeRmJourney(getNativeDatabase(),session.user.id,(await c.params).clientId),{headers:{'Cache-Control':'no-store'}});}
 catch(e){if(!(e instanceof NativeDirectoryError))console.error('[team-journey]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?(e.status===403?'This client is not in your team':e.message):'Unable to load the journey'},{status:e instanceof NativeDirectoryError?e.status:500});}
}
