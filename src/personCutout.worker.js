self.onmessage=async(event)=>{
 const {id,blob}=event.data;
 const send=(stage,progress=null)=>self.postMessage({id,stage,progress});
 try{
  send('normalizing',0);
  const bitmap=await createImageBitmap(blob,{imageOrientation:'from-image'});
  const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height)),width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));\n  const canvas=new OffscreenCanvas(width,height),ctx=canvas.getContext('2d');
  ctx.drawImage(bitmap,0,0,width,height);bitmap.close();
  const normalized=await canvas.convertToBlob({type:'image/png'});
  send('downloading',null);
  const {removeBackground}=await import('@imgly/background-removal');
  send('processing',null);
  const person=await removeBackground(normalized,{output:{format:'image/png'},progress:(key,current,total)=>{
   if(key==='fetch:download')send('downloading',total>0?Math.round(current/total*100):null);
   else send('processing',null);
  }});
  send('complete',100);self.postMessage({id,stage:'complete',photo:normalized,person});
 }catch(error){self.postMessage({id,stage:'error',message:error?.message||'Person extraction failed'})}
};