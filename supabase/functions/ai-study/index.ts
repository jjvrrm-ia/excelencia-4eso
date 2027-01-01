import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Redis } from "npm:@upstash/redis@1.41.1";
import { Ratelimit } from "npm:@upstash/ratelimit@2.2.4";
import { checkAiRateLimit } from "./rate-limit.ts";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const profiles=new Set(["GEMA RECIO","SOFÍA RECIO","JAVIER RECIO"]);
const subjects=new Set(["Matemáticas B","Física y Química","Biología y Geología (EN)","Lengua y Literatura","Inglés B2+","INGLÉS B2 – EOI COMUNIDAD DE MADRID","Geografía e Historia (EN)","Educación Física","Debate","ERASMUS PARIS","CONTROL","Plástica","Atención Educativa"]);
const subjectGuidance:Record<string,string>={
 "Matemáticas B":"Prioriza razonamiento matemático, notación correcta y resolución paso a paso. Explica qué propiedad o fórmula se aplica, comprueba el resultado y señala restricciones o dominio cuando proceda. No añadas técnicas o bloques de temario que no aparezcan en los apuntes.",
 "Física y Química":"Identifica datos y magnitudes, expresa unidades del Sistema Internacional, selecciona y justifica la ley o fórmula, despeja antes de sustituir, muestra operaciones y comprueba unidades y coherencia física. No inventes datos ni fórmulas ausentes de los apuntes.",
 "Biología y Geología (EN)":"Use clear, accurate English. Explain biological and geological terms, processes and cause-effect relationships; interpret diagrams, tables and models when present. Do not introduce syllabus content that is not supported by the notes.",
 "Lengua y Literatura":"Prioriza comprensión y comentario de texto, estructura y finalidad, gramática, sintaxis, léxico y literatura que aparezcan en los apuntes. Justifica el análisis con evidencias del texto y cuida la terminología.",
 "Inglés B2+":"Use English appropriate to B2+. Focus on grammar, vocabulary, reading and writing tasks supported by the notes; include literature only when it appears in the supplied material. Do not claim to assess listening or speaking from text alone.",
 "INGLÉS B2 – EOI COMUNIDAD DE MADRID":"Use English appropriate to B2. Focus on grammar, vocabulary, reading and writing tasks supported by the notes; do not invent course-specific assessment rules.",
 "Geografía e Historia (EN)":"Use clear English. Practise definitions of concepts, geographical location, chronology, and commentary on maps, graphs, artworks and short historical texts when those items appear in the notes. Require developed written answers and distinguish evidence from inference.",
 "Educación Física":"Prioriza conceptos, reglas, técnica, táctica, cooperación y práctica segura. No hagas valoraciones sobre la apariencia ni el cuerpo del alumno.",
 "Debate":"Formula tesis claras, razones, evidencias, contraargumentos y conclusiones; valora la escucha, el respeto y la refutación razonada.",
 "ERASMUS PARIS":"Prioriza el vocabulario, la comunicación intercultural y las tareas lingüísticas que aparezcan en el material aportado; no inventes actividades realizadas.",
 "Plástica":"Explica técnicas, materiales, composición, proceso creativo y vocabulario artístico que aparezcan en los apuntes o imágenes.",
 "Atención Educativa":"Basa las preguntas exclusivamente en el material aportado y formula tareas de comprensión, reflexión y aplicación.",
 "CONTROL":"Basa las preguntas exclusivamente en el contenido aportado y no presupongas una asignatura o temario."
};
const retryableStatuses=new Set([408,429,500,502,503,504]);

Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Método no permitido."},405);
 try{
  const auth=req.headers.get("Authorization");
  if(!auth)return reply({error:"Inicia sesión."},401);

  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
  const geminiKey=Deno.env.get("GEMINI_API_KEY");
  if(!url||!anon||!geminiKey)return reply({error:"Falta la configuración de Supabase o de Gemini."},500);

  const sb=createClient(url,anon,{global:{headers:{Authorization:auth}}});
  const {data:userData,error:userError}=await sb.auth.getUser();
  if(userError||!userData.user)return reply({error:"Sesión no válida."},401);

  const parsedRequest=await readJsonBodyLimited(req,18000000);
  if(parsedRequest.error)return reply({error:parsedRequest.error},parsedRequest.status);
  const body=parsedRequest.body,action=String(body.action||"analyze"),profile=String(body.profile||"");
  if(!profiles.has(profile))return reply({error:"Perfil no válido."},400);

  let prompt="",images:Array<{data:string;mimeType:string}>=[];
  if(action==="search"){
   const query=String(body.query||"").trim().slice(0,5000);
   if(!query)return reply({error:"Escribe una consulta."},400);
   prompt="Eres profesor de apoyo de 4.º ESO en España. Responde con rigor, claridad y ejemplos apropiados. Devuelve exclusivamente JSON con la propiedad answer como texto. Consulta: "+query;
  }else if(action==="analyze"){
   const subject=String(body.subject||"").trim(),notes=String(body.notes||"").slice(0,12000);
   if(body.images!==undefined&&!Array.isArray(body.images))return reply({error:"La lista de fotografías no tiene un formato válido."},400);
   images=body.images||[];
   if(!subjects.has(subject))return reply({error:"Selecciona una asignatura válida."},400);
   if(images.length>10)return reply({error:"Máximo diez imágenes."},400);
   let total=0;
   for(const img of images){
    if(!isValidInlineImage(img))return reply({error:"Formato o contenido de imagen no válido. Usa JPEG, PNG o WebP."},400);
    total+=img.data.length;
    if(img.data.length>1600000)return reply({error:"Una imagen supera el tamaño permitido tras la compresión."},413);
   }
   if(total>15000000)return reply({error:"Las diez imágenes superan el límite conjunto. Reduce el número de fotos."},413);
   if(!notes&&!images.length)return reply({error:"Añade apuntes o fotos."},400);
   const english=/ingl[eé]s/i.test(subject)||/\(EN\)/i.test(subject);
   prompt="Eres un profesor excelente para 4.º ESO del IES Los Castillos. Asignatura: "+subject+". "+(english?"Responde en inglés claro y apropiado para 4.º ESO.":"Responde en español de España, nivel 4.º ESO LOMLOE.")+" Enfoque didáctico específico: "+(subjectGuidance[subject]||"Basa el resumen y las preguntas exclusivamente en los apuntes aportados.")+" No inventes temario, criterios de evaluación ni porcentajes que no estén respaldados por apuntes o documentación vigente. Si la documentación del centro disponible no está actualizada, prioriza los apuntes y no presentes criterios antiguos como vigentes. Analiza las fotos y el texto sin inventar contenido. Crea resumen organizado con ideas clave, definiciones, fórmulas o fechas, ejemplos y errores frecuentes. Genera exactamente cuatro preguntas basadas en los apuntes, de dificultad creciente (Básica, Media, Alta, Reto), cada una con respuesta modelo. Texto adicional: "+notes+" Devuelve JSON con formato exacto: {\"resumen\":\"...\",\"preguntas\":[{\"pregunta\":\"...\",\"dificultad\":\"Básica\",\"rubrica\":\"...\"},{\"pregunta\":\"...\",\"dificultad\":\"Media\",\"rubrica\":\"...\"},{\"pregunta\":\"...\",\"dificultad\":\"Alta\",\"rubrica\":\"...\"},{\"pregunta\":\"...\",\"dificultad\":\"Reto\",\"rubrica\":\"...\"}]}";
  }else return reply({error:"Acción desconocida."},400);

  // Límite persistente por usuario autenticado y operación. Si Redis falla o no está configurado,
  // se bloquea la llamada a Gemini (fail closed).
  let quota;
  try{
   quota=await checkAiRateLimit({
    userId:userData.user.id,
    action,
    env:Deno.env,
    Redis,
    Ratelimit
   });
  }catch(rateLimitError){
   console.error("Servicio de límites de uso no disponible:",String(rateLimitError).slice(0,200));
   return reply({error:"El control de uso no está disponible. No se ha enviado la petición a Gemini. Inténtalo más tarde."},503);
  }
  if(!quota.allowed){
   const retryAfter=Math.max(1,Math.ceil((quota.reset-Date.now())/1000));
   return new Response(JSON.stringify({error:"Has alcanzado temporalmente el límite de uso. Inténtalo de nuevo más tarde."}),{
    status:429,
    headers:{...cors,"Content-Type":"application/json","Access-Control-Expose-Headers":"Retry-After","Retry-After":String(retryAfter)}
   });
  }

  const geminiModels:string[]=[];
  if(geminiKey){
   const primary=Deno.env.get("GEMINI_MODEL")||"gemini-3.5-flash-lite";
   const alternates=(Deno.env.get("GEMINI_FALLBACK_MODELS")||"gemini-3.1-flash-lite").split(",").map(x=>x.trim()).filter(Boolean);
   for(const candidate of [primary,...alternates])if(!geminiModels.includes(candidate))geminiModels.push(candidate);
  }

  let raw="",providerUsed="",lastFailure="";
  for(let i=0;i<geminiModels.length&&!raw;i++){
   const model=geminiModels[i];
   const attempts=2;
   for(let attempt=0;attempt<attempts&&!raw;attempt++){
    try{
     const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(geminiKey),{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({contents:[{parts:[{text:prompt},...images.map(img=>({inline_data:{mime_type:img.mimeType,data:img.data}}))]}],generationConfig:{responseMimeType:"application/json",temperature:0.35}}),
      signal:AbortSignal.timeout(45000)
     });
     const result=await response.json().catch(()=>({}));
     if(!response.ok){
      const detail=String(result?.error?.message||"Error desconocido").slice(0,250);
      lastFailure="Gemini "+model+" HTTP "+response.status+": "+detail;
      console.error(lastFailure);
      if(!retryableStatuses.has(response.status))break;
     }else{
      const candidate=result?.candidates?.[0];
      raw=candidate?.content?.parts?.map((p:{text?:string})=>p.text||"").join("").trim()||"";
      if(raw)providerUsed="Gemini ("+model+")";
      else{
       const reason=candidate?.finishReason||result?.promptFeedback?.blockReason||"sin contenido";
       lastFailure="Gemini "+model+" no generó contenido ("+String(reason)+").";
       console.error(lastFailure);
       break;
      }
     }
    }catch(error){
     lastFailure="Gemini "+model+": "+String(error).slice(0,180);
     console.error(lastFailure);
    }
    if(!raw&&attempt<attempts-1)await delay(800*(2**attempt));
   }
  }

  if(!raw){
   console.error("Todos los proveedores han fallado:",lastFailure);
   return reply({error:"Gemini no está disponible tras probar el modelo principal, el modelo gratuito alternativo y los reintentos automáticos. Vuelve a intentarlo en unos minutos. "+(lastFailure?"Detalle: "+lastFailure:"")},503);
  }

  let parsed=null;
  try{parsed=JSON.parse(raw.replace(/^\x60{3}json\s*/i,"").replace(/\x60{3}$/i,"").trim());}
  catch(parseError){
   if(action==="search")return reply({answer:raw,provider:providerUsed},200);
   return reply({error:"El servicio de IA respondió, pero no generó el formato esperado. Inténtalo de nuevo."},502);
  }
  const normalized=normalizeGeminiResult(parsed,action,providerUsed);
  if(normalized.error)return reply({error:normalized.error},normalized.status);
  return reply(normalized.body,200);
 }catch(e){
  console.error(e);
  return reply({error:"No se pudo completar la petición: "+String(e).slice(0,300)},500);
 }
});

async function readJsonBodyLimited(req:Request,maxBytes:number):Promise<any>{
 const declared=Number(req.headers.get("content-length")||0);
 if(Number.isFinite(declared)&&declared>maxBytes)return {error:"La petición supera el tamaño máximo permitido.",status:413};
 if(!req.body)return {error:"La petición no contiene datos JSON.",status:400};
 const reader=req.body.getReader(),chunks=[];let total=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   total+=value.byteLength;
   if(total>maxBytes){await reader.cancel();return {error:"La petición supera el tamaño máximo permitido.",status:413};}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 try{const parsed=JSON.parse(new TextDecoder().decode(bytes));if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return {error:"La petición JSON debe ser un objeto.",status:400};return {body:parsed};}
 catch(_){return {error:"La petición JSON no tiene un formato válido.",status:400};}
}

function isValidInlineImage(img:any):boolean{
 if(!img||typeof img.data!=="string"||!img.data.length||img.data.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(img.data))return false;
 const mime=String(img.mimeType||"").toLowerCase();
 if(!["image/jpeg","image/png","image/webp"].includes(mime))return false;
 img.mimeType=mime;
 return true;
}

function normalizeGeminiResult(parsed:any,action:string,provider:string):any{
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return {error:"Gemini no ha devuelto un objeto JSON válido.",status:502};
 if(action==="search"){
  if(typeof parsed.answer!=="string"||!parsed.answer.trim())return {error:"Gemini no ha devuelto una respuesta de texto válida.",status:502};
  return {body:{answer:parsed.answer.trim(),provider}};
 }
 const expected=["Básica","Media","Alta","Reto"];
 if(typeof parsed.resumen!=="string"||!parsed.resumen.trim()||!Array.isArray(parsed.preguntas)||parsed.preguntas.length!==4)return {error:"La IA no ha devuelto un resumen y cuatro preguntas válidas. Inténtalo de nuevo.",status:502};
 const preguntas=[];
 for(let i=0;i<expected.length;i++){
  const q=parsed.preguntas[i];
  if(!q||typeof q!=="object"||Array.isArray(q)||typeof q.pregunta!=="string"||!q.pregunta.trim()||q.dificultad!==expected[i]||typeof q.rubrica!=="string"||!q.rubrica.trim())return {error:"La IA ha devuelto una pregunta incompleta o con dificultad incorrecta. Inténtalo de nuevo.",status:502};
  preguntas.push({pregunta:q.pregunta.trim(),dificultad:q.dificultad,rubrica:q.rubrica.trim()});
 }
 return {body:{resumen:parsed.resumen.trim(),preguntas,provider}};
}

function delay(ms:number):Promise<void>{return new Promise(resolve=>setTimeout(resolve,ms));}
function reply(data:unknown,status:number):Response{return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});}
