import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { checkAiRateLimit } from "../supabase/functions/ai-study/rate-limit.ts";

function setup(overrides:Record<string,string>={}) {
  const values:Record<string,string>={
    UPSTASH_REDIS_REST_URL:"https://redis.example.test",
    UPSTASH_REDIS_REST_TOKEN:"test-token",
    AI_RATE_LIMIT_SEARCH_MAX:"12",
    AI_RATE_LIMIT_ANALYZE_MAX:"3",
    AI_RATE_LIMIT_WINDOW_SECONDS:"600",
    ...overrides
  };
  const env={get(name:string){return values[name];}};
  const calls:any[]=[];
  class FakeRedis { constructor(options:any){calls.push({kind:"redis",options});} }
  class FakeRatelimit {
    static slidingWindow(max:number,window:string){calls.push({kind:"window",max,window});return {max,window};}
    constructor(options:any){calls.push({kind:"limiter",options});}
    async limit(identifier:string){calls.push({kind:"limit",identifier});return {success:true,reset:123456,remaining:2};}
  }
  return {env,calls,Redis:FakeRedis,Ratelimit:FakeRatelimit};
}

Deno.test("deriva un identificador pseudónimo del UUID autenticado y separa operaciones",async()=>{
  const f=setup();
  const result=await checkAiRateLimit({userId:"auth-user-123",action:"analyze",env:f.env,Redis:f.Redis as any,Ratelimit:f.Ratelimit});
  assertEquals(result,{allowed:true,reset:123456,remaining:2});
  const expectedDigest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("auth-user-123"));
  const expectedIdentifier=Array.from(new Uint8Array(expectedDigest)).map(x=>x.toString(16).padStart(2,"0")).join("");
  assertEquals(f.calls.find(x=>x.kind==="limit").identifier,expectedIdentifier);
  assertEquals(f.calls.find(x=>x.kind==="limit").identifier==="auth-user-123",false);
  assertEquals(f.calls.find(x=>x.kind==="limiter").options.enableTelemetry,false);
  assertEquals(f.calls.find(x=>x.kind==="window").max,3);
  assertEquals(f.calls.find(x=>x.kind==="limiter").options.prefix,"excelencia:ai:analyze:v1");
});

Deno.test("search y analyze usan cuotas independientes",async()=>{
  const f=setup();
  await checkAiRateLimit({userId:"user",action:"search",env:f.env,Redis:f.Redis as any,Ratelimit:f.Ratelimit});
  assertEquals(f.calls.find(x=>x.kind==="window").max,12);
  assertEquals(f.calls.find(x=>x.kind==="limiter").options.prefix,"excelencia:ai:search:v1");
});

Deno.test("falla cerrado si faltan credenciales o configuración",async()=>{
  const f=setup({UPSTASH_REDIS_REST_TOKEN:""});
  await assertRejects(()=>checkAiRateLimit({userId:"user",action:"search",env:f.env,Redis:f.Redis as any,Ratelimit:f.Ratelimit}));
  const g=setup({AI_RATE_LIMIT_ANALYZE_MAX:"0"});
  await assertRejects(()=>checkAiRateLimit({userId:"user",action:"analyze",env:g.env,Redis:g.Redis as any,Ratelimit:g.Ratelimit}));
});

Deno.test("rechaza identidad u operación inválida antes de Redis",async()=>{
  const f=setup();
  await assertRejects(()=>checkAiRateLimit({userId:"",action:"analyze",env:f.env,Redis:f.Redis as any,Ratelimit:f.Ratelimit}));
  await assertRejects(()=>checkAiRateLimit({userId:"user",action:"other",env:f.env,Redis:f.Redis as any,Ratelimit:f.Ratelimit}));
  assertEquals(f.calls.length,0);
});

Deno.test("no acepta ventana fuera de rango",async()=>{
  const f=setup({AI_RATE_LIMIT_WINDOW_SECONDS:"999999"});
  await assertRejects(()=>checkAiRateLimit({userId:"user",action:"search",env:f.env,Redis:f.Redis as any,Ratelimit:f.Ratelimit}));
});

Deno.test("devuelve rechazo cuando se alcanza el límite",async()=>{
  const f=setup();
  class BlockedRatelimit extends f.Ratelimit {
    async limit(_identifier:string){return {success:false,reset:123999,remaining:0};}
  }
  const result=await checkAiRateLimit({userId:"auth-user",action:"analyze",env:f.env,Redis:f.Redis as any,Ratelimit:BlockedRatelimit});
  assertEquals(result.allowed,false);
  assertEquals(result.remaining,0);
});

Deno.test("falla cerrado si Redis no responde dentro del timeout",async()=>{
  const f=setup();
  class HangingRatelimit extends f.Ratelimit {
    async limit(_identifier:string):Promise<never>{return await new Promise(()=>{});}
  }
  await assertRejects(()=>checkAiRateLimit({userId:"auth-user",action:"search",env:f.env,Redis:f.Redis as any,Ratelimit:HangingRatelimit,timeoutMs:1}));
});

Deno.test("propaga fallos Redis para bloquear el envío a Gemini",async()=>{
  const f=setup();
  class FailedRatelimit extends f.Ratelimit {
    async limit(_identifier:string):Promise<never>{throw new Error("Redis unavailable");}
  }
  await assertRejects(()=>checkAiRateLimit({userId:"auth-user",action:"search",env:f.env,Redis:f.Redis as any,Ratelimit:FailedRatelimit}));
});
