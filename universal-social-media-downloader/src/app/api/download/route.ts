import { spawn } from 'node:child_process';
import path from 'node:path';

let running = 0;
const error = (message:string,status=400)=>Response.json({message},{status});
export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json') || Number(req.headers.get('content-length'))>10000) return error('Invalid request.');
  let url: URL;
  try {
    url = new URL((await req.json()).url);
    if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password || !url.hostname.includes('.') || url.href.length>4096) throw Error();
  } catch { return error('Enter a valid public video URL.'); }
  if(running>=4) return error('The downloader is busy. Please try again shortly.',429);
  running++;
  const worker=spawn('python3',['-I',path.join(process.cwd(),'server/video.py'),url.href],{timeout:180000,env:{NODE_ENV:process.env.NODE_ENV,PATH:process.env.PATH,LANG:'C.UTF-8'}});
  const stop=()=>{worker.kill()};
  const timer=setTimeout(stop,42000);
  req.signal.addEventListener('abort',stop,{once:true});
  let large=false;
  worker.stderr.on('data',data=>{if(data.toString().includes('TOO_LARGE'))large=true});
  const status=new Promise<number|null>(resolve=>{
    worker.once('error',()=>resolve(1));
    worker.once('close',code=>{running--;clearTimeout(timer);req.signal.removeEventListener('abort',stop);resolve(code)});
  });
  const chunks=worker.stdout[Symbol.asyncIterator]();
  try {
    let start=Buffer.alloc(0);
    while(!start.includes(10)){
      const part=await chunks.next();
      if(part.done || start.length>4096) throw Error();
      start=Buffer.concat([start,part.value]);
    }
    clearTimeout(timer);
    const end=start.indexOf(10);
    const [title,ext,size]=JSON.parse(start.subarray(0,end).toString());
    const name=(title.replace(/[^a-zA-Z0-9 _-]/g,'').trim()||'SnapSave')+'.'+ext;
    const stream=new ReadableStream({
      start(controller){if(start.length>end+1)controller.enqueue(start.subarray(end+1))},
      async pull(controller){const part=await chunks.next();if(!part.done)controller.enqueue(part.value);else if(await status===0)controller.close();else controller.error(new Error('Interrupted download'))},
      cancel:stop
    });
    return new Response(stream,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${name}"`,'Cache-Control':'no-store','X-Video-Size':String(size)}});
  } catch {stop();await status;return error(large?'This file exceeds the 250 MB limit.':'No downloadable video found. Try another public video or a direct MP4 link.',422)}
}
