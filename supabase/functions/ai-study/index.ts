import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const profiles=new Set(["GEMA RECIO","SOFÍA RECIO","JAVIER RECIO"]);
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Método no permitido."},405);
 try{
  const auth=req.headers.get("Authorization");if(!auth)return reply({error:"Inicia sesión."},401);
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),key=Deno.env.get("GEMINI_API_KEY"),model=Deno.env.get("GEMINI_MODEL")||"gemini-2.5-flash";
  if(!url||!anon||!key)return reply({error:"Faltan secretos de Supabase o Gemini."},500);
  const sb=createClient(url,anon,{global:{headers:{Authorization:auth}}});
  const {data:userData,error:userError}=await sb.auth.getUser();if(userError||!userData.user)return reply({error:"Sesión no válida."},401);
  const body=await req.json(),action=String(body.action||"analyze"),profile=String(body.profile||"");
  if(!profiles.has(profile))return reply({error:"Perfil no válido."},400);
  let parts=[];
  if(action==="search"){
   const query=String(body.query||"").trim().slice(0,5000);if(!query)return reply({error:"Escribe una consulta."},400);
   parts=[{text:"Eres profesor de apoyo de 4.º ESO en España. Responde con rigor, claridad y ejemplos apropiados. Devuelve exclusivamente JSON con la propiedad answer como texto. Consulta: "+query}];
  }else if(action==="analyze"){
   const subject=String(body.subject||"").slice(0,100),notes=String(body.notes||"").slice(0,12000),images=Array.isArray(body.images)?body.images:[];
   if(!subject)return reply({error:"Indica la asignatura."},400);if(images.length>7)return reply({error:"Máximo siete imágenes."},400);
   let total=0;for(const img of images){if(!img||typeof img.data!=="string"||!/^image\/(jpeg|png|webp)$/i.test(String(img.mimeType||"")))return reply({error:"Formato de imagen no válido."},400);total+=img.data.length;if(img.data.length>3000000)return reply({error:"Una imagen supera el tamaño permitido tras la compresión."},413);}
   if(total>18000000)return reply({error:"Las siete imágenes superan el límite conjunto. Reduce el número de fotos."},413);if(!notes&&!images.length)return reply({error:"Añade apuntes o fotos."},400);
   const english=/ingl[eé]s|biolog[ií]a|geograf[ií]a e historia/i.test(subject);
   const prompt="Eres un profesor excelente para 4.º ESO del IES Los Castillos. Asignatura: "+subject+". "+(english?"Responde en inglés claro y apropiado para 4.º ESO.":"Responde en español de España, nivel 4.º ESO LOMLOE.")+" Analiza las fotos y el texto sin inventar contenido. Crea resumen organizado con ideas clave, definiciones, fórmulas o fechas, ejemplos y errores frecuentes. Genera exactamente cuatro preguntas basadas en los apuntes, de dificultad creciente (Básica, Media, Alta, Reto), cada una con respuesta modelo. Texto adicional: "+notes+" Devuelve JSON con formato exacto: {\"resumen\":\"...\",\"preguntas\":[{\"pregunta\":\"...\",\"dificultad\":\"Básica\",\"rubrica\":\"...\"},{\"pregunta\":\"...\",\"dificultad\":\"Media\",\"rubrica\":\"...\"},{\"pregunta\":\"...\",\"dificultad\":\"Alta\",\"rubrica\":\"...\"},{\"pregunta\":\"...\",\"dificultad\":\"Reto\",\"rubrica\":\"...\"}]}";
   parts=[{text:prompt},...images.map(img=>({inline_data:{mime_type:img.mimeType,data:img.data}}))];
  }else return reply({error:"Acción desconocida."},400);
  const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:"application/json",temperature:0.35}})});
  const result=await response.json();if(!response.ok){const detail=String(result?.error?.message||"Error desconocido").slice(0,350);console.error("Gemini HTTP "+response.status,detail);return reply({error:"Gemini respondió con HTTP "+response.status+": "+detail},502);}
  const raw=result?.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("").trim()||"";
  if(!raw){
   const reason=result?.promptFeedback?.blockReason||result?.candidates?.[0]?.finishReason||"sin contenido";
   return reply({error:"Gemini no ha generado contenido ("+String(reason)+"). Comprueba el modelo configurado y vuelve a intentarlo."},502);
  }
  let parsed=null;
  try{parsed=JSON.parse(raw.replace(/^\x60{3}json\s*/i,"").replace(/\x60{3}$/i,"").trim());}
  catch(parseError){
   if(action==="search")return reply({answer:raw},200);
   throw new Error("Gemini devolvió una respuesta que no tiene el formato JSON esperado.");
  }
  if(action==="search")return reply({answer:String(parsed.answer||raw)},200);
  if(typeof parsed.resumen!=="string"||!Array.isArray(parsed.preguntas)||parsed.preguntas.length!==4)return reply({error:"La IA no ha devuelto cuatro preguntas válidas."},502);
  parsed.preguntas=parsed.preguntas.map((q,i)=>({pregunta:String(q.pregunta||""),dificultad:String(q.dificultad||["Básica","Media","Alta","Reto"][i]),rubrica:String(q.rubrica||"")}));
  return reply(parsed,200);
 }catch(e){console.error(e);return reply({error:"No se pudo completar la petición: "+String(e?.message||e).slice(0,300)},500);}
});
function reply(data,status){return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});}
