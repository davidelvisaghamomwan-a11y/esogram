const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const KEY_URL='https://www.gstatic.com/admob/reward/verifier-keys.json';
const SESSION_TTL=30*60*1000, MAX_AGE=48*60*60*1000;
let keyCache=null,keyCacheAt=0;
function error(status,code,message){return json({error:{code,message}},status);}
function b64(value){const s=value.replace(/-/g,'+').replace(/_/g,'/');const b=atob(s+'='.repeat((4-s.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0));}
function derToRaw(sig){
 if(sig.length===64)return sig;let p=0;if(sig[p++]!==0x30)throw Error('bad signature');let len=sig[p++];if(len&128){const n=len&127;len=0;for(let i=0;i<n;i++)len=(len<<8)|sig[p++];}
 if(sig[p++]!==2)throw Error('bad r');const rl=sig[p++];let r=sig.slice(p,p+rl);p+=rl;if(sig[p++]!==2)throw Error('bad s');const sl=sig[p++];let s=sig.slice(p,p+sl);
 if(r[0]===0)r=r.slice(1);if(s[0]===0)s=s.slice(1);const out=new Uint8Array(64);out.set(r.slice(-32),32-Math.min(32,r.length));out.set(s.slice(-32),64-Math.min(32,s.length));return out;
}
async function keys(){
 if(keyCache&&Date.now()-keyCacheAt<23*3600000)return keyCache;
 const r=await fetch(KEY_URL);if(!r.ok)throw Error('keys unavailable');const j=await r.json();if(!Array.isArray(j.keys)||!j.keys.length)throw Error('keys empty');keyCache=j.keys;keyCacheAt=Date.now();return keyCache;
}
async function verify(request){
 const raw=new URL(request.url).search.slice(1), sigAt=raw.lastIndexOf('&signature=');
 if(sigAt<0)throw Error('signature missing');
 const signed=raw.slice(0,sigAt), p=new URLSearchParams(raw), sig=p.get('signature'), kid=p.get('key_id');
 if(!signed||!sig||!kid)throw Error('signature fields missing');
 const entry=(await keys()).find(k=>String(k.keyId)===kid);if(!entry?.base64)throw Error('unknown key');
 const key=await crypto.subtle.importKey('spki',b64(entry.base64),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,derToRaw(b64(sig)),new TextEncoder().encode(signed));
 if(!ok)throw Error('signature invalid');return p;
}
export async function createAdRewardSession(request,env,user){
 const body=await request.json().catch(()=>({})),type=String(body.rewardType||'').toUpperCase();
 const cfg={COINS:{key:'ADMOB_REWARDED_COINS',amount:50,item:'coins'},AI_GENERATION:{key:'ADMOB_REWARDED_AI',amount:1,item:'ai_generation'}}[type];
 if(!cfg)return error(400,'invalid_reward','Choose a supported in-app reward.');
 const unit=String(env[cfg.key]||'').trim();if(!unit)return error(503,'rewarded_ad_unconfigured','This rewarded ad is not configured yet.');
 const day=new Date().toISOString().slice(0,10);
 const usage=await env.DB.prepare("SELECT (SELECT COUNT(*) FROM ad_reward_sessions WHERE user_id=? AND substr(created_at,1,10)=? AND status='pending' AND expires_at>?) AS sessions,(SELECT COUNT(*) FROM ad_rewards WHERE user_id=? AND day=?) AS rewards").bind(user.id,day,new Date().toISOString(),user.id,day).first();
 if(Number(usage?.sessions||0)+Number(usage?.rewards||0)>=5)return error(429,'daily_reward_limit','Daily rewarded-ad limit reached. Try again tomorrow.');
 const id=crypto.randomUUID(),created=new Date().toISOString(),expires=new Date(Date.now()+SESSION_TTL).toISOString();
 await env.DB.prepare("INSERT INTO ad_reward_sessions(id,user_id,reward_type,reward_amount,ad_unit_id,placement,status,expires_at,created_at) VALUES(?,?,?,?,?,'ai_studio','pending',?,?)").bind(id,user.id,type,cfg.amount,unit,expires,created).run();
 return json({id,userId:user.id,adUnitId:unit,rewardType:type,rewardAmount:cfg.amount,rewardItem:cfg.item,expiresAt:expires},201);
}
export async function getAdRewardSession(request,env,user,id){
 const row=await env.DB.prepare('SELECT id,reward_type,reward_amount,status,expires_at,completed_at FROM ad_reward_sessions WHERE id=? AND user_id=?').bind(id,user.id).first();
 if(!row)return error(404,'reward_session_not_found','Reward session not found.');
 const coins=await env.DB.prepare('SELECT balance FROM user_reward_coins WHERE user_id=?').bind(user.id).first();
 const credits=await env.DB.prepare('SELECT ai_credits FROM user_ad_credits WHERE user_id=?').bind(user.id).first();
 const currentStatus = row.status === 'pending' && new Date(row.expires_at).getTime() <= Date.now() ? 'expired' : row.status;
 return json({id:row.id,status:currentStatus,rewardType:row.reward_type,rewardAmount:Number(row.reward_amount),expiresAt:row.expires_at,balance:Number(coins?.balance||0),aiCredits:Number(credits?.ai_credits||0)});
}
export async function handleAdMobSsv(request,env){
 try{
  const p=await verify(request),tx=String(p.get('transaction_id')||''),sid=String(p.get('custom_data')||''),uid=String(p.get('user_id')||''),unit=String(p.get('ad_unit')||''),amount=Number(p.get('reward_amount')),item=String(p.get('reward_item')||'').toLowerCase(),stamp=Number(p.get('timestamp'));
  if(!tx||!sid||!uid||!unit||!Number.isFinite(amount)||!Number.isFinite(stamp))return error(400,'invalid_ssv_payload','Required AdMob reward fields are missing.');
  const age=Date.now()-stamp;if(age < -300000 || age > MAX_AGE)return error(400,'expired_ssv','AdMob callback is outside the accepted time window.');
  const session=await env.DB.prepare('SELECT * FROM ad_reward_sessions WHERE id=?').bind(sid).first();
  if(!session||session.user_id!==uid||session.ad_unit_id!==unit||Number(session.reward_amount)!==amount||(session.reward_type==='COINS'?item!=='coins':item!=='ai_generation'))return error(409,'reward_session_mismatch','AdMob reward does not match an Esogram reward session.');
  const now=new Date().toISOString(),day=now.slice(0,10);
  await env.DB.batch([
   env.DB.prepare('INSERT OR IGNORE INTO admob_ssv_events(transaction_id,session_id,ad_unit_id,user_id,reward_type,reward_amount,timestamp_ms,processed_at,created_at) VALUES(?,?,?,?,?,?,?,NULL,?)').bind(tx,sid,unit,uid,session.reward_type,amount,String(stamp),now),
   env.DB.prepare("UPDATE ad_reward_sessions SET status='granted',ssv_transaction_id=?,completed_at=? WHERE id=? AND status='pending' AND expires_at>?").bind(tx,now,sid,now),
   env.DB.prepare('INSERT OR IGNORE INTO user_reward_coins(user_id,balance,total_earned,updated_at) VALUES(?,0,0,?)').bind(uid,now),
   env.DB.prepare('INSERT OR IGNORE INTO user_ad_credits(user_id,ai_credits,updated_at) VALUES(?,0,?)').bind(uid,now),
   env.DB.prepare("UPDATE user_reward_coins SET balance=balance+?,total_earned=total_earned+?,updated_at=? WHERE user_id=? AND EXISTS(SELECT 1 FROM admob_ssv_events e JOIN ad_reward_sessions s ON s.id=e.session_id WHERE e.transaction_id=? AND e.processed_at IS NULL AND s.status='granted' AND s.ssv_transaction_id=e.transaction_id AND s.reward_type='COINS')").bind(amount,amount,now,uid,tx),
   env.DB.prepare("UPDATE user_ad_credits SET ai_credits=ai_credits+?,updated_at=? WHERE user_id=? AND EXISTS(SELECT 1 FROM admob_ssv_events e JOIN ad_reward_sessions s ON s.id=e.session_id WHERE e.transaction_id=? AND e.processed_at IS NULL AND s.status='granted' AND s.ssv_transaction_id=e.transaction_id AND s.reward_type='AI_GENERATION')").bind(amount,now,uid,tx),
   env.DB.prepare("INSERT INTO ad_rewards(id,user_id,ad_unit_id,placement,reward_type,reward_amount,day,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM ad_reward_sessions WHERE id=? AND status='granted' AND ssv_transaction_id=?) AND NOT EXISTS(SELECT 1 FROM admob_ssv_events WHERE transaction_id=? AND processed_at IS NOT NULL)").bind(crypto.randomUUID(),uid,unit,session.placement,session.reward_type,amount,day,now,sid,tx,tx),
   env.DB.prepare('UPDATE admob_ssv_events SET processed_at=? WHERE transaction_id=? AND processed_at IS NULL').bind(now,tx)
  ]);
  return new Response('OK',{status:200});
 }catch(e){console.error('AdMob SSV rejected',e?.message||e);return error(400,'invalid_admob_ssv','AdMob reward verification failed.');}
}
