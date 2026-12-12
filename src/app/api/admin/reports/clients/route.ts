import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeClientReport} from '@/lib/db/repository/native-client-report';

export const maxDuration=60;

/** Admin Reports: client counts by dietitian, plan, client status and plan duration. Read-only. */
export async function GET(request:NextRequest){
 try{
  const session=await getServerSession(authOptions);
  if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});
  if(session.user.role!=='admin')return nativeResponseJson({error:'Admin access required'},{status:403});
  return nativeResponseJson(await nativeClientReport(getNativeDatabase(),session.user.id as string,request.nextUrl.searchParams));
 }catch(e){
  if(!(e instanceof NativeDirectoryError))console.error('[client-report]',e);
  return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to load the report'},{status:e instanceof NativeDirectoryError?e.status:500});
 }
}
