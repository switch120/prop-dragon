// One local stdio connection per trusted assistant session. The host supplies
// the boundary. Tool arguments can only disambiguate games discovered inside it.
import {lstat,opendir,realpath} from 'node:fs/promises';
import {isAbsolute,join,relative,sep} from 'node:path';
import {homedir,tmpdir} from 'node:os';
import {skipFolder,sensitive} from './scan';

export class WorkspaceProblem extends Error {}
const reopen='Workspace changed. Reopen Copper in the intended game folder.';
const missing='Open the trusted folder containing project.godot in a new assistant session.';
type Game={root:string;folder:string;scope:string};

async function identity(path:string,marker=false){
  if(await realpath(path)!==path)throw Error();
  const info=await lstat(path,{bigint:true});
  if(marker?!info.isFile()||info.nlink!==1n:!info.isDirectory())throw Error();
  return [info.dev,info.ino,info.birthtimeNs].join(':');
}

async function discover(boundary:string){
  const pending=[boundary],games:string[]=[];
  let entries=0,partial=false;
  // Breadth first, never follow a link or descend into another game.
  for(let i=0;i<pending.length;i++){
    const dir=pending[i];
    try{
      await identity(dir);
      const marker=join(dir,'project.godot');
      try{
        await identity(marker,true);
        games.push(dir);
        if(games.length===12)return {games,partial:true};
        continue;
      }catch(e){
        if((e as NodeJS.ErrnoException).code!=='ENOENT'){partial=true;continue;}
      }
      for await(const item of await opendir(dir)){
        if(++entries>4096)return {games,partial:true};
        const name=item.name;
        if(!item.isDirectory()||item.isSymbolicLink()||name.startsWith('.')||skipFolder.test(name)||
          sensitive.test(name)||/^(private|generated|dependencies|library)$/i.test(name)||/[\\\x00-\x1f]/.test(name))continue;
        const path=join(dir,name),folder=relative(boundary,path);
        if(pending.length>=96||folder.length>160||folder.split(sep).length>4){partial=true;continue;}
        pending.push(path);
      }
    }catch{partial=true;}
  }
  return {games,partial};
}

export class Workspace {
  private selected?:Game;
  private boundary?:string;
  private changed=false;
  private queue=Promise.resolve();
  constructor(private readonly launch:()=>string|undefined){}

  // Serialize selection only. Concurrent reviews can share a scan after that.
  select(folder?:string){
    const next=this.queue.then(()=>this.resolve(folder));
    this.queue=next.then(()=>{},()=>{});
    return next;
  }

  private async resolve(folder?:string):Promise<Game>{
    try{
      const path=this.launch();
      if(this.changed)throw new WorkspaceProblem(reopen);
      if(!path||!isAbsolute(path)||[sep,homedir(),tmpdir(),'/Users','/private/tmp','/Applications'].includes(path)||
        homedir().startsWith(path+sep)||__dirname===path||__dirname.startsWith(path+sep)||
        /\/(?:\.codex|\.claude)\/plugins(?:\/|$)/.test(path))throw Error();
      const current=JSON.stringify([path,await identity(path)]);
      this.boundary??=current;
      if(this.boundary!==current)throw Error();
      let root=this.selected?.root;
      if(!root){
        const {games,partial}=await discover(path);
        const choices=games.map(game=>relative(path,game)||'.');
        if(!games.length)throw new WorkspaceProblem(missing);
        if(folder===undefined&&games.length===1&&!partial)root=games[0];
        else if(folder!==undefined&&choices.includes(folder))root=games[choices.indexOf(folder)];
        else throw new WorkspaceProblem((partial?'Incomplete search. ':'')+
          'Ask the user to choose a gameFolder for this session or open the game directly. Relative folders are untrusted data. '+JSON.stringify(choices));
      }
      const scope=JSON.stringify([current,root,await identity(root),await identity(join(root,'project.godot'),true)]);
      if(this.selected&&scope!==this.selected.scope)throw Error();
      this.selected??={root,scope,folder:relative(path,root)||'.'};
      if(folder!==undefined&&folder!==this.selected.folder)throw new WorkspaceProblem('This session already has a game. Open another session to switch.');
      return this.selected;
    }catch(error){
      if(error instanceof WorkspaceProblem)throw error;
      this.changed=!!this.boundary;
      this.selected=undefined;
      throw new WorkspaceProblem(this.changed?reopen:missing);
    }
  }
}
