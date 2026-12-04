import { createAuthClient } from '@neondatabase/auth';
window.umapiAccount={state:'loading'};
async function syncAccount(){
  try{
    const response=await fetch('/api/auth-config',{cache:'no-store'});
    if(!response.ok) throw new Error('config');
    const {authUrl}=await response.json();
    const auth=createAuthClient(authUrl);
    const result=await auth.getSession();
    if(result.error) throw new Error('session');
    const user=result.data?.user;
    window.umapiAccount=user?.emailVerified?{state:'member',user:{name:String(user.name||'')}}:{state:'guest'};
  }catch{window.umapiAccount={state:'error'};}
  if(typeof render==='function')render();
}
syncAccount();
window.addEventListener('pageshow',event=>{if(event.persisted)syncAccount();});
