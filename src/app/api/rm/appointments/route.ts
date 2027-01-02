import {nativeResponseJson} from '@/lib/api/native-response';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeRmAppointments} from '@/lib/db/repository/native-rm';

/** RM panel: appointments of the clients assigned to this RM. View only. */
export async function GET(){
 try{const session=await getServerSession(authOptions);if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});return nativeResponseJson(await nativeRmAppointments(getNativeDatabase(),session.user.id),{headers:{'Cache-Control':'no-store'}});}
 catch(e){if(!(e instanceof NativeDirectoryError))console.error('[rm-appointments]',e);return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load appointments'},{status:e instanceof NativeDirectoryError?e.status:500});}
}
