import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeRmClients} from '@/lib/db/repository/native-rm';

/** RM panel: the clients assigned to this RM. View only. */
export async function GET(r:NextRequest){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await nativeRmClients(getNativeDatabase(),session.user.id,r.nextUrl.searchParams),{headers:{'Cache-Control':'no-store'}});}
 catch(e){if(!(e instanceof NativeDirectoryError))console.error('[rm-clients]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load clients'},{status:e instanceof NativeDirectoryError?e.status:500});}
}
