import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeStaffTransferOptions,transferNativeStaffClients} from '@/lib/db/repository/native-bulk-transfer';

export const maxDuration=60;

async function admin(){
 const session=await getServerSession(authOptions);
 if(!session?.user)return {error:nativeResponseJson({error:'Unauthorized'},{status:401})};
 if(session.user.role!=='admin')return {error:nativeResponseJson({error:'Admin access required'},{status:403})};
 return {userId:session.user.id as string};
}
const fail=(e:unknown,fallback:string)=>{
 if(!(e instanceof NativeDirectoryError))console.error('[bulk-transfer]',e);
 return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:fallback},{status:e instanceof NativeDirectoryError?e.status:500});
};

/** Clients of this dietitian / health counselor, and who they can be moved to. */
export async function GET(_r:NextRequest,c:{params:Promise<{staffId:string}>}){
 try{const auth=await admin();if(auth.error)return auth.error;const {staffId}=await c.params;return nativeResponseJson(await nativeStaffTransferOptions(getNativeDatabase(),auth.userId,staffId));}
 catch(e){return fail(e,'Unable to load clients');}
}

/** Moves up to 25 of this person's clients to another active dietitian / health counselor. */
export async function POST(r:NextRequest,c:{params:Promise<{staffId:string}>}){
 try{const auth=await admin();if(auth.error)return auth.error;const {staffId}=await c.params;return nativeResponseJson(await transferNativeStaffClients(getNativeDatabase(),auth.userId,staffId,await r.json().catch(()=>null)));}
 catch(e){return fail(e,'Unable to transfer clients');}
}
