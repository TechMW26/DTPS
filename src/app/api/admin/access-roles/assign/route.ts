import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {assignAccessRole} from '@/lib/db/repository/native-access-roles';

/** Super Admin: give an admin a role, or make them a Super Admin again (roleId null). */
export async function POST(request:NextRequest){
 try{
  const session=await getServerSession(authOptions);
  if(session?.user?.role!=='admin')return nativeResponseJson({error:'Admin access required'},{status:403});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=='object')return nativeResponseJson({error:'Invalid request'},{status:400});
  return nativeResponseJson({success:true,...await assignAccessRole(getNativeDatabase(),session.user.id as string,body)});
 }catch(e){
  if(!(e instanceof NativeDirectoryError))console.error('[access-roles/assign]',e);
  return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to assign the role'},{status:e instanceof NativeDirectoryError?e.status:500});
 }
}
