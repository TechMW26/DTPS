import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeDietitianClientReport} from '@/lib/db/repository/native-client-report';

export const maxDuration=60;

/** Dietitian Reports: their own clients by plan, client status and plan duration. Read-only. */
export async function GET(request:NextRequest){
 try{
  const session=await getServerSession(authOptions);
  if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});
  if(session.user.role!=='dietitian')return nativeResponseJson({error:'Dietitian access required'},{status:403});
  return nativeResponseJson(await nativeDietitianClientReport(getNativeDatabase(),session.user.id as string,request.nextUrl.searchParams));
 }catch(e){
  if(!(e instanceof NativeDirectoryError))console.error('[dietitian-client-report]',e);
  return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load the report'},{status:e instanceof NativeDirectoryError?e.status:500});
 }
}
