const normalizeEmail=value=>typeof value==='string'?value.trim().toLowerCase():'';
function privileged(email){
 const key=normalizeEmail(email);if(!key)return false;
 try{const owners=JSON.parse(process.env.UMAPI_OWNER_EMAILS||'[]');if(Array.isArray(owners)&&owners.some(e=>normalizeEmail(e)===key))return true;}catch{}
 try{const managers=JSON.parse(process.env.UMAPI_MANAGER_ACCOUNTS||'{}');if(managers&&Object.hasOwn(managers,key)&&Array.isArray(managers[key])&&managers[key].some(h=>['solaris','dorado','meisa'].includes(h)))return true;}catch{}
 return false;
}
async function monitorAccess(sql,email){
 if(process.env.VERCEL_GIT_COMMIT_REF!=='demo'||privileged(email))return true;
 const [row]=await sql`SELECT active FROM public.umapi_demo_monitor_access WHERE email=${normalizeEmail(email)}`;
 return row?.active===true;
}
module.exports={normalizeEmail,monitorAccess};
