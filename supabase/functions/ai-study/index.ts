import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const profiles=new Set(["GEMA RECIO","SOFÍA RECIO","JAVIER RECIO"]);
const retryableStatuses=new Set([408,429,500,502,503,504]);

Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Método no permitido."},405);
 try{
  const auth=req.headers.get("Authorization");
  if(!auth)return reply({error:"Inicia sesión."},401);

  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
  const geminiKey=Deno.env.get("GEMINI_API_KEY");
  const openaiKey=Deno.env.get("OPENAI_API_KEY");
  if(!url||!anon||(!geminiKey&&!openaiKey))return reply({error:"Falta la configuración de Supabase o de al menos un proveedor de IA."},500);

  const sb=createClient(url,anon,{global:{headers:{Authorization:auth}}});
  const {data:userData,error:userError}=await sb.auth.getUser();
  if(userError||!userData.user)return reply({error:"Sesión no válida."},401);

  const body=await req.json(),action=String(body.action||"analyze"),profile=String(body.profile||"");
  if(!profiles.has(profile))return reply({error:"Perfil no válido."},400);

  let prompt="",images=[];
  if(action==="search"){
   const query=String(body.query||"").trim().slice(0,5000);
   if(!query)return reply({error:"Escribe una consulta."},400);
   prompt="Eres profesor de apoyo de 4.º ESO en España. Responde con rigor, claridad y ejemplos apropiados. Devuelve exclusivamente JSON con la propiedad answer como texto. Consulta: "+query;
  }else if(action==="analyze"){
   const subject=String(body.subject||"").slice(0,100),notes=String(body.notes||"").slice(0,12000);
   images=Array.isArray(body.images)?body.images:[];
   if(!subject)return reply({error:"Indica la asignatura."},400);
   if(images.length>10)return reply({error:"Máximo diez imágenes."},400);
   let total=0;
   for(const img of images){
    if(!img||typeof img.data!=="string"||!/^image\/(jpeg|png|webp)$/i.test(String(img.mimeType||"")))return reply({error:"Formato de imagen no válido."},400);
    total+=img.data.length;
    if(img.data.length>1600000)return reply({error:"Una imagen supera el tamaño permitido tras la compresión."},413);
   }
   if(total>15000000)return reply({error:"Las diez imágenes superan el límite conjunto. Reduce el número de fotos."},413);
   if(!notes&&!images.length)return reply({error:"Añade apuntes o fotos."},400);
   const english=/ingl[eé]s/i.test(subject)||/\(EN\)/i.test(subject);
   prompt="Eres un profesor excelente para 4.º ESO del IES Los Castillos. Asignatura: "+subject+". "+(english?"Responde en inglés claro y apropiado para 4.º ESO.":"Responde en español de España, nivel 4.º ESO LOMLOE.")+" Analiza las fotos y el texto sin inventar contenido. Crea resumen organizado con ideas clave, definiciones, fórmulas o fechas, ejemplos y errores frecuentes. Genera exactamente cuatro preguntas basadas en los apuntes, de dificultad creciente (Básica, Media, Alta, Reto), cada una con respuesta modelo. Texto adicional: "+notes+" Devuelve JSON con formato exacto: {\\"resumen\\":\\"...\\",\\"preguntas\\":[{\\"pregunta\\":\\"...\\",\\"dificultad\\":\\"Básica\\",\\"rubrica\\":\\"...\\"},{\\"pregunta\\":\\"...\\",\\"dificultad\\":\\"Media\\",\\"rubrica\\":\\"...\\"},{\\"pregunta\\":\\"...\\",\\"dificultad\\":\\"Alta\\",\\"rubrica\\":\\"...\\"},{\\"pregunta\\":\\"...\\",\\"dificultad\\":\\"Reto\\",\\"rubrica\\":\\"...\\"}]}";
  }else return reply({error:"Acción desconocida."},400);

  const geminiModels=[];
  if(geminiKey){
   const primary=Deno.env.get("GEMINI_MODEL")||"gemini-3.5-flash-lite";
   const alternates=(Deno.env.get("GEMINI_FALLBACK_MODELS")||"").split(",").map(x=>x.trim()).filter(Boolean);
   for(const candidate of [primary,...alternates])if(!geminiModels.includes(candidate))geminiModels.push(candidate);
  }

  let raw="",providerUsed="",lastFailure="";
  for(let i=0;i<geminiModels.length&&!raw;i++){
   const model=geminiModels[i];
   const attempts=i===0?2:1;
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
      raw=candidate?.content?.parts?.map(p=>p.text||"").join("").trim()||"";
      if(raw)providerUsed="Gemini ("+model+")";
      else{
       const reason=candidate?.finishReason||result?.promptFeedback?.blockReason||"sin contenido";
       lastFailure="Gemini "+model+" no generó contenido ("+String(reason)+").";
       console.error(lastFailure);
       break;
      }
     }
    }catch(error){
     lastFailure="Gemini "+model+": "+String(error?.message||error).slice(0,180);
     console.error(lastFailure);
    }
    if(!raw&&attempt<attempts-1)await delay(800*(2**attempt));
   }
  }

  if(!raw&&openaiKey){
   try{
    const openaiModel=Deno.env.get("OPENAI_MODEL")||"gpt-6-luna";
    const content=[{type:"input_text",text:prompt},...images.map(img=>({type:"input_image",image_url:"data:"+img.mimeType+";base64,"+img.data,detail:"auto"}))];
    const response=await fetch("https://api.openai.com/v1/responses",{
     method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+openaiKey},
     body:JSON.stringify({model:openaiModel,input:[{role:"user",content}],text:{format:{type:"json_object"}},store:false}),
     signal:AbortSignal.timeout(60000)
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok){
     const detail=String(result?.error?.message||"Error desconocido").slice(0,250);
     lastFailure="Proveedor alternativo HTTP "+response.status+": "+detail;
     console.error(lastFailure);
    }else{
     raw=(result?.output||[]).flatMap(item=>item.content||[]).filter(item=>item.type==="output_text").map(item=>item.text||"").join("").trim();
     if(!raw)lastFailure="El proveedor alternativo no devolvió texto.";
     else providerUsed="Proveedor alternativo";
    }
   }catch(error){
    lastFailure="Proveedor alternativo: "+String(error?.message||error).slice(0,180);
    console.error(lastFailure);
   }
  }

  if(!raw){
   console.error("Todos los proveedores han fallado:",lastFailure);
   return reply({error:"Ahora mismo los servicios de IA no están disponibles. Hemos realizado reintentos automáticos. Vuelve a intentarlo en unos minutos. "+(lastFailure?"Detalle: "+lastFailure:"")},503);
  }

  let parsed=null;
  try{parsed=JSON.parse(raw.replace(/^\x60{3}json\s*/i,"").replace(/\x60{3}$/i,"").trim());}
  catch(parseError){
   if(action==="search")return reply({answer:raw,provider:providerUsed},200);
   return reply({error:"El servicio de IA respondió, pero no generó el formato esperado. Inténtalo de nuevo."},502);
  }
  if(action==="search")return reply({answer:String(parsed.answer||raw),provider:providerUsed},200);
  if(typeof parsed.resumen!=="string"||!Array.isArray(parsed.preguntas)||parsed.preguntas.length!==4)return reply({error:"La IA no ha devuelto cuatro preguntas válidas. Inténtalo de nuevo."},502);
  parsed.preguntas=parsed.preguntas.map((q,i)=>({pregunta:String(q.pregunta||""),dificultad:String(q.dificultad||["Básica","Media","Alta","Reto"][i]),rubrica:String(q.rubrica||"")}));
  parsed.provider=providerUsed;
  return reply(parsed,200);
 }catch(e){
  console.error(e);
  return reply({error:"No se pudo completar la petición: "+String(e?.message||e).slice(0,300)},500);
 }
});

function delay(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
function reply(data,status){return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});}
