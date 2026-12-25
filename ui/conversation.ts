type Turn={question:string;reply:string};

// The native JSON parser allows 8 KiB, including escaping and UTF-8 expansion.
// Keep the current question and the most recent complete excerpts that fit.
export function conversationBody(question:string,topic:string,version:string,turns?:Turn[],context?:string){
  const previous=turns?.slice(-4).map(t=>({question:t.question.slice(0,350),reply:t.reply.slice(0,600)}));
  const encode=()=>JSON.stringify({question,previous,topic,version,context});
  let body=encode();
  const encoder=new TextEncoder();
  while(previous?.length&&encoder.encode(body).length>8192){
    previous.shift();
    body=encode();
  }
  return body;
}
