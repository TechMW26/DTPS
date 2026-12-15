import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {deleteAccessRole,updateAccessRole} from '@/lib/db/repository/native-access-roles';

function fail(e:unknown){
 if(!(e instanceof NativeDirectoryError))console.error('[access-roles]',e);
 return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to update roles'},{status:e instanceof NativeDirectoryError?e.status:500});
}

/** Super Admin: change a role's name or permissions. */
export async function PATCH(request:NextRequest,{params}:{params:Promise<{roleId:string}>}){
 try{
  const session=await getServerSession(authOptions);
  if(session?.user?.role!=='admin')return nativeResponseJson({error:'Admin access required'},{status:403});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=='object')return nativeResponseJson({error:'Invalid request'},{status:400});
  const {roleId}=await params;
  return nativeResponseJson({success:true,role:await updateAccessRole(getNativeDatabase(),session.user.id as string,roleId,body)});
 }catch(e){return fail(e);}
}

/** Super Admin: delete a role nobody is using. */
export async function DELETE(_request:NextRequest,{params}:{params:Promise<{roleId:string}>}){
 try{
  const session=await getServerSession(authOptions);
  if(session?.user?.role!=='admin')return nativeResponseJson({error:'Admin access required'},{status:403});
  const {roleId}=await params;
  return nativeResponseJson({success:true,...await deleteAccessRole(getNativeDatabase(),session.user.id as string,roleId)});
 }catch(e){return fail(e);}
}
