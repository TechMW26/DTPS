import {nativeResponseJson} from '@/lib/api/native-response';
import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth/config';
import {getNativeDatabase} from '@/lib/db/database';
import {nativeMediaJson} from '@/lib/api/native-media-json';
import {listAdminClientChat,NativeMessageError} from '@/lib/db/repository/native-messages';

/** RM, read-only: chats of a client assigned to this RM, with their dietitians (?with=dietitian) or health counselors (?with=health_counselor). */
export async function GET(request:NextRequest,{params}:{params:Promise<{clientId:string}>}){
 try{
  const session=await getServerSession(authOptions);
  if(!session?.user)return nativeResponseJson({error:'Unauthorized'},{status:401});
  if(session.user.role!=='rm')return nativeResponseJson({error:'RM access required'},{status:403});
  const {clientId}=await params,search=request.nextUrl.searchParams;
  const role=search.get('with')==='health_counselor'?'health_counselor':'dietitian';
  const page=Math.min(10000,Math.max(1,parseInt(search.get('page')||'1',10)||1));
  const limit=Math.min(200,Math.max(1,parseInt(search.get('limit')||'100',10)||100));
  const db=getNativeDatabase();
  return nativeResponseJson(await nativeMediaJson(db,await listAdminClientChat(db,session.user.id as string,clientId,role,page,limit)));
 }catch(e){
  if(!(e instanceof NativeMessageError))console.error('[rm-chats]',e);
  return nativeResponseJson({error:e instanceof NativeMessageError?e.message:'Unable to load the chat'},{status:e instanceof NativeMessageError?e.status:500});
 }
}
