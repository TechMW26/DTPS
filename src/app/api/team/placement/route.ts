import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {readNativeTeamPlacement,writeNativeTeamPlacement} from '@/lib/db/repository/native-team';

const fail=(e:unknown)=>{if(!(e instanceof NativeDirectoryError))console.error('[team-placement]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to save the team position'},{status:e instanceof NativeDirectoryError?e.status:500});};

/** Admin: a staff member's Position + Reports-to, and who they can report to. */
export async function GET(r:NextRequest){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await readNativeTeamPlacement(getNativeDatabase(),session.user.id,r.nextUrl.searchParams.get('userId')||''),{headers:{'Cache-Control':'private, no-store'}});}
 catch(e){return fail(e);}
}

/** Admin: set Position + Reports-to. */
export async function PUT(r:NextRequest){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await writeNativeTeamPlacement(getNativeDatabase(),session.user.id,await r.json()));}
 catch(e){return fail(e);}
}
