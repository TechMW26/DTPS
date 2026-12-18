import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeAssignRm,nativeRmOptions} from '@/lib/db/repository/native-rm';

type Context={params:Promise<{clientId:string}>};
const failure=(e:unknown)=>{if(!(e instanceof NativeDirectoryError))console.error('[client-rm]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to update the RM'},{status:e instanceof NativeDirectoryError?e.status:500});};

/** RMs to choose from and the client's current RM (health counselor of the client, or admin). */
export async function GET(_r:NextRequest,c:Context){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await nativeRmOptions(getNativeDatabase(),session.user.id,(await c.params).clientId));}catch(e){return failure(e);}
}

/** Assign or remove the client's RM: {rmId: "<id>" | null}. */
export async function PATCH(r:NextRequest,c:Context){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});const body=await r.json().catch(()=>null);return nativeResponseJson(await nativeAssignRm(getNativeDatabase(),session.user.id,(await c.params).clientId,body));}catch(e){return failure(e);}
}
