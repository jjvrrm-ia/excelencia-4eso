type RateLimitEnv = { get(name:string): string | undefined };
type RateLimitResult = { allowed:boolean; reset:number; remaining:number };

function positiveInteger(value:string|undefined,name:string):number {
  if(!value || !/^[1-9][0-9]*$/.test(value)) throw new Error("Configuración ausente o inválida: "+name);
  const parsed=Number(value);
  if(!Number.isSafeInteger(parsed) || parsed>1000000) throw new Error("Configuración fuera de rango: "+name);
  return parsed;
}

export async function checkAiRateLimit(args:{
  userId:string;
  action:string;
  env:RateLimitEnv;
  Redis:new (options:{url:string;token:string})=>any;
  Ratelimit:any;
  timeoutMs?:number;
}):Promise<RateLimitResult> {
  const {userId,action,env,Redis,Ratelimit,timeoutMs=4000}=args;
  if(typeof userId!=="string"||!userId.trim()) throw new Error("Identidad autenticada no válida.");
  if(action!=="search"&&action!=="analyze") throw new Error("Operación de IA no válida.");

  const url=env.get("UPSTASH_REDIS_REST_URL");
  const token=env.get("UPSTASH_REDIS_REST_TOKEN");
  if(!url||!token||!/^https:\/\//.test(url)) throw new Error("Faltan las credenciales Redis del servidor.");

  const maxRequests=positiveInteger(env.get(action==="search"?"AI_RATE_LIMIT_SEARCH_MAX":"AI_RATE_LIMIT_ANALYZE_MAX"),"AI_RATE_LIMIT_"+action.toUpperCase()+"_MAX");
  const windowSeconds=positiveInteger(env.get("AI_RATE_LIMIT_WINDOW_SECONDS"),"AI_RATE_LIMIT_WINDOW_SECONDS");
  if(windowSeconds<10||windowSeconds>86400) throw new Error("La ventana de límite debe estar entre 10 y 86400 segundos.");

  // No se envía el UUID de Supabase a Redis: se deriva un identificador pseudónimo.
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(userId));
  const redisIdentifier=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");

  const redis=new Redis({url,token});
  const limiter=new Ratelimit({
    redis,
    limiter:Ratelimit.slidingWindow(maxRequests,windowSeconds+" s"),
    prefix:"excelencia:ai:"+action+":v1",
    analytics:false,
    enableTelemetry:false
  });
  let timeoutId:ReturnType<typeof setTimeout>|undefined;
  try{
    const timeout=new Promise<never>((_,reject)=>{
      timeoutId=setTimeout(()=>reject(new Error("Tiempo de espera agotado al consultar Redis.")),timeoutMs);
    });
    const result=await Promise.race([limiter.limit(redisIdentifier),timeout]);
    if(!result||typeof result.success!=="boolean"||!Number.isFinite(result.reset)||!Number.isFinite(result.remaining)) {
      throw new Error("Respuesta Redis incompleta.");
    }
    return {allowed:result.success,reset:result.reset,remaining:result.remaining};
  }finally{
    if(timeoutId!==undefined)clearTimeout(timeoutId);
  }
}
