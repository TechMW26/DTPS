import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {createAccessRole,listAccessRoles} from '@/lib/db/repository/native-access-roles';

function fail(e:unknown){
 if(!(e instanceof NativeDirectoryError))console.error('[access-roles]',e);
 return nativeResponseJson({error:e instanceof NativeDirectoryError?e.message:'Unable to update roles'},{status:e instanceof NativeDirectoryError?e.status:500});
}
async function superSession(){
 const session=await getServerSession(authOptions);
 if(!session?.user)return null;
 return session.user.role==='admin'?session:null;
}

/** Super Admin: list roles, sections and admins. */
export async function GET(){
 try{
  const session=await superSession();
  if(!session)return nativeResponseJson({error:'Admin access required'},{status:403});
  return nativeResponseJson(await listAccessRoles(getNativeDatabase(),session.user.id as string));
 }catch(e){return fail(e);}
}

/** Super Admin: create a role. */
export async function POST(request:NextRequest){
 try{
  const session=await superSession();
  if(!session)return nativeResponseJson({error:'Admin access required'},{status:403});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=='object')return nativeResponseJson({error:'Invalid request'},{status:400});
  return nativeResponseJson({success:true,role:await createAccessRole(getNativeDatabase(),session.user.id as string,body)},{status:201});
 }catch(e){return fail(e);}
}
