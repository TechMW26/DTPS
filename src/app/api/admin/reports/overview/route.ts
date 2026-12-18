import {nativeResponseJson} from '@/lib/api/native-response';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeReportingDataset} from '@/lib/db/repository/native-reporting';

export const maxDuration=60;

/** Reporting dashboard: every client with their plans, for the dashboard and detailed reports. Read-only. */
export async function GET(){
 try{
  const session=await getServerSession(authOptions);
  if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});
  if(session.user.role!=='admin')return nativeResponseJson({error:'Admin access required'},{status:403});
  return nativeResponseJson(await nativeReportingDataset(getNativeDatabase(),session.user.id as string),{headers:{'Cache-Control':'no-store'}});
 }catch(e){
  if(!(e instanceof NativeDirectoryError))console.error('[reporting]',e);
  return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load the reports'},{status:e instanceof NativeDirectoryError?e.status:500});
 }
}
